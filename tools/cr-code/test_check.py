import unittest
from check import changed_ranges,touched,verdict
class GuardTests(unittest.TestCase):
    def test_hunks(self):
        self.assertEqual(changed_ranges('@@ -3,2 +3,0 @@\n@@ -8 +7,2 @@'),[(3,3),(7,8)])
    def test_intersection(self):
        self.assertTrue(touched({'x':[(5,6)]},'x',4,5))
        self.assertFalse(touched({'x':[(5,6)]},'x',7,9))
    def row(self,cc=3,cov=100,crap=3,changed=True):
        return dict(path='x',start=1,name='m',complexity=cc,coverage=cov,crap=crap,changed=changed)
    def test_old_debt_allowed(self):
        self.assertEqual(verdict([self.row(80,0,6480,False)],[],True),[])
    def test_exact_threshold(self):
        self.assertTrue(verdict([self.row(10,100,10)],[],True))
    def test_missing_coverage(self):
        self.assertTrue(verdict([self.row(2,None,None)],[],True))
    def test_coverage_regression(self):
        self.assertTrue(verdict([self.row(4,0,20)],[],True))
    def test_clean(self):
        self.assertEqual(verdict([self.row()],[],True),[])
    def test_duplicate_with_unchanged_file(self):
        p=dict(left=dict(file='x',start_line=1),right=dict(file='y',start_line=2),score=.8,changed=True)
        self.assertTrue(verdict([], [p],True))
        p['changed']=False
        self.assertEqual(verdict([], [p],True),[])

# Repository-level integration tests exercise the actual checker and tree-sitter.
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from check import compare_parse_issues, parse_issues, selected_source, unmeasured_ranges


class RepositoryGuardTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='cr-code-guard-test-')
        self.addCleanup(self.temp.cleanup)
        self.repo = Path(self.temp.name) / 'repo'
        self.repo.mkdir()
        self.git('init', '-q')
        self.git('config', 'user.email', 'contract@example.invalid')
        self.git('config', 'user.name', 'CR guard contract')
        self.write('src/example.ts', 'export function value(): number { return 1; }\n')
        self.base = self.commit('baseline')
        self.output = Path(self.temp.name) / 'report.json'

    def git(self, *args):
        return subprocess.check_output(['git', '-C', str(self.repo), *args],
                                       stderr=subprocess.STDOUT, text=True).strip()

    def write(self, path, content):
        file = self.repo / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(content, encoding='utf-8')

    def commit(self, message):
        self.git('add', '-A')
        self.git('commit', '-qm', message)
        return self.git('rev-parse', 'HEAD')

    def check(self, base=None, static=True, language='typescript'):
        self.output.unlink(missing_ok=True)
        args = ['--static-only'] if static else []
        result = subprocess.run([sys.executable, str(Path(__file__).with_name('check.py')),
                                 '--root', str(self.repo), '--source-root', 'src',
                                 '--language', language, '--base', base or self.base,
                                 '--output', str(self.output), *args],
                                text=True, capture_output=True)
        self.assertTrue(self.output.exists(), result.stdout + result.stderr)
        return result.returncode, json.loads(self.output.read_text())

    def test_earlier_commit_in_cumulative_push_not_hidden(self):
        long_body = '\n'.join('  if (x === %s) return %s;' % (i, i) for i in range(12))
        self.write('src/example.ts', 'export function value(x: number): number {\n'+long_body+'\n  return 0;\n}\n')
        intermediate = self.commit('adds complex method')
        self.write('README.md', 'Only docs change at tip.\n')
        self.commit('docs')
        rc, report = self.check()
        self.assertEqual(rc, 2)
        self.assertTrue(any('CRAP' in error for error in report['failures']))
        rc, report = self.check(intermediate)
        self.assertEqual(rc, 0)  # Why the workflow must not use github.event.before.
        self.assertFalse(report['global_certified'])
        self.assertEqual(report['changed_functions'], 0)

    def test_non_ancestor_fails_closed(self):
        old_branch = self.git('branch', '--show-current')
        self.git('checkout', '-qb', 'unrelated-base')
        self.write('README.md', 'different history\n')
        unrelated = self.commit('not an ancestor')
        self.git('checkout', '-q', old_branch)
        self.write('README.md', 'current history\n')
        self.commit('tip')
        rc, report = self.check(unrelated)
        self.assertEqual(rc, 2)
        self.assertIn('not an ancestor', report['failures'][0])

    def test_dirty_tracked_or_untracked_source_fails(self):
        self.write('src/example.ts', 'export function value(): number { return 2; }\n')
        rc, report = self.check()
        self.assertEqual(rc, 2)
        self.assertIn('dirty', report['failures'][0])
        self.git('checkout', '--', 'src/example.ts')
        self.write('src/untracked.ts', 'export const x = 1;\n')
        rc, report = self.check()
        self.assertEqual(rc, 2)
        self.assertIn('dirty', report['failures'][0])

    def test_ignored_analyzable_source_fails(self):
        self.write('.gitignore', 'src/hidden.ts\n')
        self.commit('ignore config')
        self.write('src/hidden.ts', 'export const neverChecked = true;\n')
        rc, report = self.check()
        self.assertEqual(rc, 2)
        self.assertIn('Ignored untracked', report['failures'][0])

    def test_new_parser_error_fails_even_when_other_function_exists(self):
        self.write('src/broken.ts', 'export function broken( { /\n')
        self.commit('bad syntax')
        rc, report = self.check()
        self.assertEqual(rc, 2)
        self.assertTrue(report['new_parser_issues'])

    def test_existing_identical_parser_error_is_reported_without_blocking(self):
        self.write('src/broken.ts', 'export function broken( { /\n')
        old = self.commit('synthetic pre-existing parser error')
        self.write('src/broken.ts', '/* comment only */\nexport function broken( { /\n')
        self.commit('moves existing parser error')
        rc, report = self.check(old)
        self.assertEqual(rc, 0, report)
        self.assertTrue(report['existing_parser_issues'])
        self.assertTrue(report['review_required'])

    def test_tsx_mts_cts_are_selected(self):
        self.write('src/widget.tsx', 'export function widget() { return <div />; }\n')
        self.write('src/module.mts', 'export function m() { return 1; }\n')
        self.write('src/module.cts', 'export function c() { return 2; }\n')
        self.commit('variants')
        rc, report = self.check()
        self.assertEqual(rc, 0, report)
        self.assertEqual(report['changed_functions'], 3)
        self.assertEqual(report['source_files'], 4)

    def test_exclusions_and_declarations_not_silently_passed_globally(self):
        self.write('src/type.ts', 'export interface Contact { name: string }\n')
        self.write('src/form.html', '<div></div>\n')
        self.write('src/contract.d.ts', 'declare function foo(): string;\n')
        self.write('package.json', '{"private": true}\n')
        self.write('src/example.spec.ts', 'export const test = 1;\n')
        self.commit('declarations and excluded changes')
        rc, report = self.check()
        self.assertEqual(rc, 0, report)
        self.assertTrue(report['review_required'])
        self.assertFalse(report['global_certified'])
        self.assertEqual(report['changed_functions'], 0)
        self.assertEqual(report['unmeasured_source_changes'][0]['path'], 'src/type.ts')
        categories = {row['category'] for row in report['excluded_changed_paths']}
        self.assertEqual(categories, {'unsupported_selected_source', 'declarations_outside_metric',
                                      'outside_selected_scope', 'tests_outside_metric'})

    def test_deleted_source_is_inventoried(self):
        self.write('src/other.ts', 'export const x = 1;\n')
        old = self.commit('add second file')
        (self.repo / 'src/other.ts').unlink()
        self.commit('delete second file')
        rc, report = self.check(old)
        self.assertEqual(rc, 0, report)
        self.assertIn({'path': 'src/other.ts', 'category': 'deleted_source_not_measured'},
                      report['excluded_changed_paths'])


    def test_coverage_mode_declaration_only_is_not_global_pass(self):
        self.write('src/type.ts', 'export interface Contact { name: string }\n')
        self.commit('declaration only')
        # A synthetic LCOV fixture is deliberate here: validates status handling,
        # never an actual project test/report.
        self.write('coverage/lcov.info', 'TN:\nSF:src/example.ts\nDA:1,1\nend_of_record\n')
        rc, report = self.check(static=False)
        self.assertEqual(rc, 0, report)
        self.assertEqual(report['status'], 'PASS_CHANGED_SCOPE_WITH_LIMITATIONS')
        self.assertFalse(report['global_certified'])
        self.assertTrue(report['review_required'])

    def test_constructor_change_is_inventoried_not_silenced(self):
        self.write('src/Example.java', 'class Example { Example() {} int value() { return 1; } }\n')
        old = self.commit('java example')
        self.write('src/Example.java', 'class Example {\n Example() { System.out.println(1); }\n int value() { return 1; }\n}\n')
        self.commit('constructor changed')
        rc, report = self.check(old, language='java')
        self.assertEqual(rc, 0, report)
        self.assertTrue(report['unmeasured_source_changes'])
        self.assertTrue(report['review_required'])
        self.assertFalse(report['global_certified'])


class ScopeUnits(unittest.TestCase):
    def test_zero_line_deletion_anchor(self):
        self.assertEqual(changed_ranges('@@ -1 +0,0 @@'), [(1, 1)])

    def test_subtract_measured_ranges(self):
        self.assertEqual(unmeasured_ranges([(1, 8)], [(2, 4), (6, 7)]), [(1, 1), (5, 5), (8, 8)])

    def test_test_and_declaration_variants_are_excluded(self):
        self.assertTrue(selected_source('x.tsx', 'typescript'))
        self.assertFalse(selected_source('x.spec.tsx', 'typescript'))
        self.assertFalse(selected_source('x.d.mts', 'typescript'))
        self.assertFalse(selected_source('x.js', 'typescript'))

    def test_parser_issue_multiset(self):
        issue = parse_issues('function broken( { /', 'src/x.ts', 'typescript')
        self.assertTrue(issue)
        new, existing = compare_parse_issues(issue, issue + issue)
        self.assertEqual(len(existing), len(issue))
        self.assertEqual(len(new), len(issue))


if __name__ == '__main__':
    unittest.main()
