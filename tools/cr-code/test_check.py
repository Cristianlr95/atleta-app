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
if __name__=='__main__': unittest.main()
