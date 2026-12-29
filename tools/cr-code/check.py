#!/usr/bin/env python3
"""ATLETA CR-CODE-01: gate analyzed changed functions, inventory blind spots."""
import argparse
from collections import Counter
from dataclasses import asdict
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

KIT = Path(__file__).resolve().parent
sys.path[:0] = [str(KIT / 'vendor' / p / 'src') for p in ('crapper', 'dryer', 'mutator')]
from crapper.languages import functions_in_file
from crapper.languages.treesitter import parse
from crapper.coverage import load_bundle
from crapper.crap import crap_score
from dryer.scan import scan_files, find_duplicates

SUFFIXES = {'java': ('.java',), 'typescript': ('.ts', '.tsx', '.mts', '.cts')}
TS_VARIANTS = ('.ts', '.tsx', '.mts', '.cts')
TEST_SUFFIXES = tuple(prefix + suffix for prefix in ('.spec', '.test') for suffix in TS_VARIANTS)
DECL_SUFFIXES = ('.d.ts', '.d.mts', '.d.cts')


def git(root, *args):
    return subprocess.check_output(['git', '-C', str(root), *args]).decode('utf-8')


def git_paths(root, *args):
    return [path for path in git(root, *args).split('\0') if path]


def changed_ranges(diff):
    ranges = []
    for line in diff.splitlines():
        match = re.match(r'^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@', line)
        if match:
            start, count = int(match[1]), int(match[2] or 1)
            # Zero-line deletions anchor at the preceding new line (or line 1).
            start = max(1, start)
            ranges.append((start, start + max(1, count) - 1))
    return ranges


def touched(ranges, path, start, end):
    return any(a <= end and b >= start for a, b in ranges.get(path, []))


def unmeasured_ranges(ranges, spans):
    """Subtract parsed function intervals; declarations are reported, not blocked."""
    result = []
    for start, end in ranges:
        cursor = start
        for left, right in sorted(spans):
            if right < cursor or left > end:
                continue
            if left > cursor:
                result.append((cursor, min(end, left - 1)))
            cursor = max(cursor, right + 1)
            if cursor > end:
                break
        if cursor <= end:
            result.append((cursor, end))
    return result


def selected_source(path, language):
    return path.endswith(SUFFIXES[language]) and not path.endswith(TEST_SUFFIXES + DECL_SUFFIXES)


def test_path(path):
    return path.endswith(TEST_SUFFIXES) or path.startswith('src/test/') or path.startswith('e2e/')


def inside(path, root):
    return path == root or path.startswith(root.rstrip('/') + '/')


def grammar(path, language):
    return 'tsx' if language == 'typescript' and path.endswith('.tsx') else language


def parse_issues(source, path, language):
    """Tree-sitter ERROR/missing nodes, fingerprinted to compare against base."""
    data, tree = parse(source, grammar(path, language))
    issues = []
    stack = [tree.root_node] if tree.root_node.has_error else []
    while stack:
        node = stack.pop()
        if node.type == 'ERROR' or node.is_missing:
            # Missing tokens have no bytes. Preserve their parent kind and context.
            parent_type = node.parent.type if node.parent else ''
            token = data[node.start_byte:node.end_byte]
            signature = hashlib.sha256(node.type.encode() + b'\0' + parent_type.encode() + b'\0' + token).hexdigest()
            issues.append(dict(kind=node.type, missing=node.is_missing,
                               start=node.start_point[0]+1, end=node.end_point[0]+1,
                               signature=signature))
        stack.extend(reversed(node.children))
    return issues


def compare_parse_issues(before, after):
    prior = Counter(item['signature'] for item in before)
    new, existing = [], []
    for item in after:
        signature = item['signature']
        if prior[signature]:
            prior[signature] -= 1
            existing.append(item)
        else:
            new.append(item)
    return new, existing


def require_ancestor(root, base):
    git(root, 'cat-file', '-e', base + '^{commit}')
    if subprocess.run(['git', '-C', str(root), 'merge-base', '--is-ancestor', base, 'HEAD'],
                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        raise ValueError('Base is not an ancestor of checked-out HEAD')


def clean_selected_source(root, source_root, language):
    # Check all tracked files in the scope, including staged edits and deletions.
    if git(root, 'status', '--porcelain=v1', '--untracked-files=all', '--', source_root):
        raise ValueError('Selected source tree is dirty: commit/stash changes or use a clean checkout')
    # Ignored analyzable source must not sneak into an otherwise "clean" scan.
    ignored = git_paths(root, 'ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', source_root)
    if any(selected_source(path, language) for path in ignored):
        raise ValueError('Ignored untracked analyzable source in selected tree')


def classify_unmeasured(path, source_root, language, exists):
    if test_path(path):
        return 'tests_outside_metric'
    if path.endswith(DECL_SUFFIXES):
        return 'declarations_outside_metric'
    if inside(path, source_root):
        if not exists and selected_source(path, language):
            return 'deleted_source_not_measured'
        return 'unsupported_selected_source'
    if path.startswith('tools/cr-code/') or path.startswith('.github/workflows/'):
        return 'quality_or_workflow_tooling'
    return 'outside_selected_scope'


def verdict(rows, pairs, require_coverage):
    failures = []
    for row in rows:
        if row['changed'] and (row['complexity'] >= 10 or
                              (require_coverage and (row['coverage'] is None or row['crap'] >= 10))):
            failures.append(f"CRAP: {row['path']}:{row['start']} {row['name']} (CC={row['complexity']}, CRAP={row['crap']})")
    for pair in pairs:
        if pair['changed']:
            failures.append(f"DRY: {pair['left']['file']}:{pair['left']['start_line']} vs {pair['right']['file']}:{pair['right']['start_line']} ({pair['score']:.3f})")
    return failures


def analyze(opts):
    root = opts.root.resolve()
    src = (root / opts.source_root).resolve()
    if not src.is_relative_to(root) or src == root or not src.is_dir():
        raise ValueError('invalid source root')
    source_root = src.relative_to(root).as_posix()
    if opts.source_root != source_root:
        raise ValueError('source root must be canonical repository-relative path')
    if not re.fullmatch(r'[a-f0-9]{40}', opts.base):
        raise ValueError('base must be exact commit SHA')
    require_ancestor(root, opts.base)
    clean_selected_source(root, source_root, opts.language)

    all_changed = git_paths(root, 'diff', '--no-ext-diff', '--no-renames', '--name-only', '-z', opts.base, 'HEAD')
    tracked = git_paths(root, 'ls-files', '-z', '--', source_root)
    selected = [path for path in tracked if selected_source(path, opts.language)]
    files = []
    for path in selected:
        file = root / path
        # Do not silently skip tracked symlinks or follow them out of scope.
        if file.is_symlink() or not file.is_file() or not file.resolve().is_relative_to(src):
            raise ValueError(f'Selected source is not a regular file within scope: {path}')
        files.append(file)
    if not files:
        raise ValueError('No source files')
    selected_set = set(selected)
    changed_selected = [path for path in all_changed if path in selected_set]
    ranges = {path: changed_ranges(git(root, 'diff', '--no-ext-diff', '--no-renames',
                                      '--unified=0', opts.base, 'HEAD', '--', path))
              for path in changed_selected}
    bundle = None if opts.static_only else load_bundle(root)
    if bundle is not None:
        if not (bundle.jacoco if opts.language == 'java' else bundle.lcov):
            raise ValueError('Fresh coverage report missing')
        bundle.bind_sources(selected)

    rows, new_parser_issues, existing_parser_issues = [], [], []
    for file in files:
        path = file.relative_to(root).as_posix()
        source = file.read_text(encoding='utf-8')
        if path in ranges:
            after = parse_issues(source, path, opts.language)
            if after:
                old_object = f'{opts.base}:{path}'
                old_exists = subprocess.run(['git', '-C', str(root), 'cat-file', '-e', old_object],
                                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
                before = parse_issues(git(root, 'show', old_object), path, opts.language) if old_exists else []
                new, existing = compare_parse_issues(before, after)
                new_parser_issues.extend(dict(path=path, **item) for item in new)
                existing_parser_issues.extend(dict(path=path, **item) for item in existing)
        for function in functions_in_file(opts.language, source, path, str(root)):
            cov = None if bundle is None else bundle.percent_for(function)
            rows.append(dict(path=path, name=function.name, namespace=function.namespace,
                             start=function.start_line, end=function.end_line, complexity=function.complexity,
                             coverage=cov, crap=crap_score(function.complexity, cov),
                             changed=touched(ranges, path, function.start_line, function.end_line)))
    # A repository with only declarations still has an inventory, not a certified metric.
    entries, warnings = scan_files(files, root, 4, 20)
    if warnings:
        raise ValueError('DRY parser warnings: ' + str(warnings[:10]))
    pairs = []
    for pair in find_duplicates(entries, .80):
        item = asdict(pair)
        item['changed'] = any(touched(ranges, span.file, span.start_line, span.end_line)
                              for span in (pair.left, pair.right))
        pairs.append(item)
    failures = verdict(rows, pairs, not opts.static_only)
    failures.extend(f"New parser error: {item['path']}:{item['start']} ({item['kind']})"
                    for item in new_parser_issues)

    outside = [dict(path=path, category=classify_unmeasured(path, source_root, opts.language,
                                                           (root / path).exists()))
               for path in all_changed if path not in selected_set]
    spans_by_file = {}
    for row in rows:
        spans_by_file.setdefault(row['path'], []).append((row['start'], row['end']))
    unmeasured = []
    for path, path_ranges in ranges.items():
        gaps = unmeasured_ranges(path_ranges, spans_by_file.get(path, []))
        if gaps or not path_ranges:
            unmeasured.append(dict(path=path, changed_ranges=gaps,
                                   category='outside_extracted_function_spans'))
    changed_functions = sum(row['changed'] for row in rows)
    limitations = bool(outside or unmeasured or existing_parser_issues or not changed_functions)
    status = ('FAIL' if failures else 'STATIC_ONLY' if opts.static_only else
              'PASS_CHANGED_SCOPE_WITH_LIMITATIONS' if limitations else 'PASS_CHANGED_SCOPE')
    return dict(base=opts.base, head=git(root, 'rev-parse', 'HEAD').strip(),
                mode='static-only' if opts.static_only else 'coverage',
                scope=source_root, source_files=len(files), global_certified=False,
                functions=len(rows), complexity_ge_10=sum(row['complexity'] >= 10 for row in rows),
                duplicate_pairs=len(pairs), changed_functions=changed_functions,
                changed_pairs=sum(pair['changed'] for pair in pairs),
                changed_paths=all_changed, changed_selected_paths=changed_selected,
                unmeasured_source_changes=unmeasured, excluded_changed_paths=outside,
                new_parser_issues=new_parser_issues, existing_parser_issues=existing_parser_issues,
                review_required=limitations or bool(failures), failures=failures, status=status,
                mutation='NOT_RUN', rows=sorted(rows, key=lambda row: -row['complexity']), pairs=pairs)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', type=Path, default=Path.cwd())
    parser.add_argument('--source-root', required=True)
    parser.add_argument('--language', choices=['java', 'typescript'], required=True)
    parser.add_argument('--base', required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--static-only', action='store_true')
    opts = parser.parse_args()
    try:
        report = analyze(opts)
    except (ValueError, subprocess.CalledProcessError, OSError) as error:
        report = dict(status='FAIL', base=opts.base, global_certified=False,
                      failures=[str(error)], review_required=True, mutation='NOT_RUN')
    opts.output.parent.mkdir(parents=True, exist_ok=True)
    opts.output.write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps({key: value for key, value in report.items() if key not in ('rows', 'pairs')}, indent=2))
    return 2 if report['status'] == 'FAIL' else 0


if __name__ == '__main__':
    sys.exit(main())
