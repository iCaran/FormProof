import assert from 'node:assert/strict';
import test from 'node:test';
import { mutationThreshold } from '../../scripts/mutation-threshold.mjs';

test('mutation threshold starts at the baseline and rises after each complete week up to 80', () => {
  const start = '2026-12-12T00:00:00+05:30';
  const schedule = [
    ['2026-12-11T23:59:59.999+05:30', 0], [start, 0], ['2026-12-18T23:59:59.999+05:30', 0],
    ['2026-12-19T00:00:00+05:30', 1], ['2026-12-26T00:00:00+05:30', 2],
    ['2027-01-02T00:00:00+05:30', 3],
  ];
  for (const score of [62.375, 72.375, 80, 81]) for (const [now, elapsedWeeks] of schedule) {
    let expected = score;
    for (let week = 0; week < elapsedWeeks && expected < 80; week++) expected = Math.min(expected + 5, 80);
    assert.equal(mutationThreshold(score, start, Date.parse(now)), expected, `score ${score}, date ${now}`);
  }
});
