#!/usr/bin/env python3
"""CR-CODE-01 experimental Java/TypeScript gate. Run in a disposable checkout only."""
import argparse, hashlib, json, os, subprocess, sys
from pathlib import Path

KIT = Path(__file__).resolve().parent
VENDOR = KIT / 'vendor'
ALLOWED = {'.java', '.ts', '.tsx', '.mts', '.cts'}
MARK = 'CR-CODE-01 disposable checkout\n'
sys.path.insert(0, str(VENDOR / 'mutator' / 'src'))
from mutator.edn import loads


def parse_metrics(path, key):
    data = loads(path.read_text(encoding='utf-8'))
    if not isinstance(data, dict) or not isinstance(data.get(key), list):
        raise ValueError(f'invalid metric: {path.name}')
    return data[key]


def assess(crap, pairs, forms, mutator_rc, mutator_log):
    failures = []
    if not crap or any(row.get('crap') is None or row.get('coverage') is None for row in crap):
        failures.append('No reliable CRAP/coverage entries')
    high = [row for row in crap if row.get('crap') is not None and row['crap'] >= 10]
    if high:
        failures.append(f'{len(high)} function(s) with CRAP >= 10')
    duplicates = [row for row in pairs if row['score'] >= 0.80]
    if duplicates:
        failures.append(f'{len(duplicates)} structural duplicate pair(s)')
    counts = {k: sum(int(row[k]) for row in forms) for k in ('killed','survived','uncovered','sites')}
    if not forms or counts['sites'] == 0:
        failures.append('No mutation sites: gate cannot certify this run')
    if counts['killed'] + counts['survived'] + counts['uncovered'] != counts['sites']:
        failures.append('Incomplete mutation accounting')
    if counts['survived'] or counts['uncovered']:
        failures.append(f"Mutation survivors={counts['survived']}; uncovered={counts['uncovered']}")
    if mutator_rc != 0:
        failures.append(f'Mutator exit={mutator_rc}')
    if 'CR_GATE_INCONCLUSIVE' in mutator_log:
        failures.append('Mutation infrastructure failure or timeout')
    return {'failures':failures,'crap_max':max((r['crap'] for r in crap if r.get('crap') is not None),default=None),
            'functions':len(crap),'duplicate_pairs':len(duplicates),'mutations':counts}


def safe_root(root, source):
    root = root.resolve(strict=True)
    if not root.is_dir() or root == Path('/'):
        raise ValueError('invalid root')
    marker = root / '.cr-code-disposable'
    if not marker.is_file() or marker.is_symlink() or marker.read_text() != MARK:
        raise ValueError('requires disposable checkout marker')
    src = (root / source).resolve(strict=True)
    if not src.is_dir() or not src.is_relative_to(root) or src == root:
        raise ValueError('source root must be inside checkout')
    for p in src.rglob('*'):
        if p.is_symlink():
            raise ValueError('symlink in source root')
    files = [p for p in src.rglob('*') if p.is_file()]
    if not any(p.suffix in ALLOWED for p in files):
        raise ValueError('no validated Java/TypeScript source files')
    if any(p.suffix in {'.js','.jsx','.py','.go','.rs','.swift','.kt','.clj'} for p in files):
        raise ValueError('unvalidated language in selected root; separate scope')
    for p in (root / 'target', root / 'coverage', root / '.metrics'):
        if p.exists() or p.is_symlink():
            raise ValueError(f'stale artifact or symlink: {p.name}; use a fresh copy')
    return root, src


def digest_tree(src):
    return {str(p.relative_to(src)):hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(src.rglob('*')) if p.is_file() and not p.is_symlink()}


def run(cmd, root, env, timeout):
    p = subprocess.run(cmd,cwd=root,env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=timeout)
    return p.returncode,p.stdout


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--root',required=True,type=Path)
    ap.add_argument('--source-root',default='src');ap.add_argument('--adapter',default='test.sh')
    ap.add_argument('--output',required=True,type=Path)
    ap.add_argument('--timeout',type=int,default=180);a=ap.parse_args()
    output=a.output.resolve();output.mkdir(parents=True,exist_ok=False)
    report={'status':'FAIL','failures':[],'steps':{}}
    try:
        root,src=safe_root(a.root,a.source_root)
        adapter=(root/a.adapter).resolve(strict=True)
        if not adapter.is_file() or not adapter.is_relative_to(root) or not a.adapter.replace('/','').replace('-','').replace('_','').replace('.','').isalnum():
            raise ValueError('invalid trusted adapter path')
        adapter_rel=adapter.relative_to(root).as_posix()
        # Explicitly pass only environment variables needed for local compilation/tests.
        env={k:v for k,v in os.environ.items() if k in ('PATH','HOME','TMPDIR','JAVA_HOME','CR_ECJ','CR_JACOCO_AGENT','CR_JACOCO_CLI')}
        env.update({'PYTHONDONTWRITEBYTECODE':'1','PYTHONNOUSERSITE':'1','PIP_NO_INDEX':'1','npm_config_offline':'true',
                    'PYTHONPATH':os.pathsep.join(str(VENDOR/t/'src') for t in ('crapper','dryer','mutator'))})
        before=digest_tree(src)
        def step(name,cmd):
            rc,log=run(cmd,root,env,a.timeout); (output/(name+'.log')).write_text(log,encoding='utf-8')
            report['steps'][name]=rc;return rc,log
        rc,_=step('baseline',['bash',adapter_rel]);
        if rc!=0:raise ValueError('baseline test failure')
        rc,_=step('coverage',['bash',adapter_rel,'coverage']);
        if rc!=0:raise ValueError('coverage command failure')
        reports=[p for p in root.glob('target/**/jacoco.xml') if p.is_file()]+[p for p in root.glob('coverage/**/lcov.info') if p.is_file()]+[p for p in root.glob('target/coverage/**/lcov.info') if p.is_file()]
        if not reports or not all(p.stat().st_size>0 for p in reports):raise ValueError('no fresh coverage report')
        common=['--root',str(root),'--source-root',a.source_root]
        py=sys.executable
        rc,_=step('crapper',[py,'-m','crapper',*common,'--use-existing-coverage','--threshold','10']);
        if rc not in (0,2):raise ValueError('Crapper error')
        rc,_=step('dryer',[py,'-m','dryer',*common,'--threshold','0.80']);
        if rc!=0:raise ValueError('Dryer error')
        rc,log=step('mutator',[py,'-m','mutator',*common,'--use-existing-coverage','--mutate-all','--test-command','bash '+adapter_rel,'--max-workers','2','--timeout-factor','15','--verbose'])
        crap=parse_metrics(root/'.metrics/crap.edn','entries')
        dry=parse_metrics(root/'.metrics/dry.edn','candidates')
        forms=[]
        for p in sorted((root/'.metrics/mutate').glob('*.edn')):
            forms.extend(parse_metrics(p,'forms'))
        report.update(assess(crap,dry,forms,rc,log))
        if before!=digest_tree(src):report['failures'].append('source tree changed')
        report['status']='PASS' if not report['failures'] else 'FAIL'
    except (OSError,ValueError,KeyError,TypeError,subprocess.TimeoutExpired) as exc:
        report['failures'].append(str(exc))
    (output/'gate.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2));return 0 if report['status']=='PASS' else 2

if __name__=='__main__':sys.exit(main())
