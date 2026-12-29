import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positionLevel } from '../src/position-level.util.ts';
test('Exact XP thresholds and progress', () => {
  for(const [xp,expected] of [
    [0,{level:1,currentXp:0,requiredXp:100,percent:0}],
    [25,{level:1,currentXp:25,requiredXp:100,percent:25}],
    [99,{level:1,currentXp:99,requiredXp:100,percent:99}],
    [100,{level:2,currentXp:0,requiredXp:125,percent:0}],
    [150,{level:2,currentXp:50,requiredXp:125,percent:40}],
    [224,{level:2,currentXp:124,requiredXp:125,percent:99}],
    [225,{level:3,currentXp:0,requiredXp:150,percent:0}],
    [374,{level:3,currentXp:149,requiredXp:150,percent:99}],
    [375,{level:4,currentXp:0,requiredXp:175,percent:0}]
  ] as const) assert.deepEqual(positionLevel(xp), expected);
});
