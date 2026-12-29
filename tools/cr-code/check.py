#!/usr/bin/env python3
"""ATLETA CR-CODE-01: report existing debt, gate newly changed functions."""
import argparse, json, re, subprocess, sys
from pathlib import Path
from dataclasses import asdict
KIT=Path(__file__).resolve().parent
sys.path[:0]=[str(KIT/'vendor'/p/'src') for p in ('crapper','dryer','mutator')]
from crapper.languages import functions_in_file
from crapper.coverage import load_bundle
from crapper.crap import crap_score
from dryer.scan import scan_files, find_duplicates

def git(root,*args):
    return subprocess.check_output(['git','-C',str(root),*args]).decode()

def changed_ranges(diff):
    ranges=[]
    for line in diff.splitlines():
        m=re.match(r'^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@',line)
        if m:
            start=int(m[1]); count=int(m[2] or 1)
            # Deletion-only hunks may change the function across this boundary.
            ranges.append((max(1,start),start+max(1,count)-1))
    return ranges

def touched(ranges,path,start,end):
    return any(a<=end and b>=start for a,b in ranges.get(path,[]))

def verdict(rows,pairs,require_coverage):
    failures=[]
    for r in rows:
        if r['changed'] and (r['complexity']>=10 or (require_coverage and (r['coverage'] is None or r['crap']>=10))):
            failures.append(f"CRAP: {r['path']}:{r['start']} {r['name']} (CC={r['complexity']}, CRAP={r['crap']})")
    for p in pairs:
        if p['changed']:
            failures.append(f"DRY: {p['left']['file']}:{p['left']['start_line']} vs {p['right']['file']}:{p['right']['start_line']} ({p['score']:.3f})")
    return failures

def main():
    a=argparse.ArgumentParser()
    a.add_argument('--root',type=Path,default=Path.cwd());a.add_argument('--source-root',required=True)
    a.add_argument('--language',choices=['java','typescript'],required=True)
    a.add_argument('--base',required=True);a.add_argument('--output',type=Path,required=True)
    a.add_argument('--static-only',action='store_true')
    opts=a.parse_args(); root=opts.root.resolve(); src=(root/opts.source_root).resolve()
    if not src.is_relative_to(root) or src==root or not src.is_dir(): raise ValueError('invalid source root')
    if not re.fullmatch(r'[a-f0-9]{40}',opts.base): raise ValueError('base must be exact commit SHA')
    git(root,'cat-file','-e',opts.base+'^{commit}')
    suffix='.java' if opts.language=='java' else '.ts'
    files=sorted(p for p in src.rglob('*'+suffix) if p.is_file() and not p.is_symlink() and not p.name.endswith(('.spec.ts','.test.ts','.d.ts')))
    if not files: raise ValueError('No source files')
    ranges={}
    for p in files:
        path=p.relative_to(root).as_posix()
        ranges[path]=changed_ranges(git(root,'diff','--no-ext-diff','--no-renames','--unified=0',opts.base,'HEAD','--',path))
    bundle=None if opts.static_only else load_bundle(root)
    if bundle is not None:
        if not (bundle.jacoco if opts.language=='java' else bundle.lcov): raise ValueError('Fresh coverage report missing')
        bundle.bind_sources([p.relative_to(root).as_posix() for p in files])
    rows=[]
    for p in files:
        path=p.relative_to(root).as_posix()
        for f in functions_in_file(opts.language,p.read_text(encoding='utf-8'),path,str(root)):
            cov=None if bundle is None else bundle.percent_for(f)
            # A missing mapping on a changed function cannot certify coverage.
            rows.append(dict(path=path,name=f.name,namespace=f.namespace,start=f.start_line,end=f.end_line,complexity=f.complexity,coverage=cov,crap=crap_score(f.complexity,cov),changed=touched(ranges,path,f.start_line,f.end_line)))
    if not rows: raise ValueError('No parsed functions')
    entries,warnings=scan_files(files,root,4,20)
    if warnings: raise ValueError('DRY parser warnings: '+str(warnings[:10]))
    pairs=[]
    for p in find_duplicates(entries,.80):
        d=asdict(p)
        d['changed']=any(touched(ranges,s.file,s.start_line,s.end_line) for s in (p.left,p.right))
        pairs.append(d)
    failures=verdict(rows,pairs,not opts.static_only)
    report=dict(base=opts.base,head=git(root,'rev-parse','HEAD').strip(),mode='static-only' if opts.static_only else 'coverage',
        functions=len(rows),complexity_ge_10=sum(x['complexity']>=10 for x in rows),
        duplicate_pairs=len(pairs),changed_functions=sum(x['changed'] for x in rows),
        changed_pairs=sum(x['changed'] for x in pairs),failures=failures,
        status='FAIL' if failures else ('STATIC_ONLY' if opts.static_only else 'PASS_CHANGED_SCOPE'),
        mutation='NOT_RUN',rows=sorted(rows,key=lambda x:-x['complexity']),pairs=pairs)
    opts.output.parent.mkdir(parents=True,exist_ok=True);opts.output.write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k not in ('rows','pairs')},indent=2))
    return 2 if failures else 0
if __name__=='__main__': sys.exit(main())
