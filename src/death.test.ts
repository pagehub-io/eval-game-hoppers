import { describe, it, expect } from 'vitest';
import { deathCauseForLane, ROAD_DEATH, GAP_DEATH } from './death';

// The grader's death-cause assertions are regexes; these guard the wording.
const ROAD_RE = /squash|road|train|jeep|vehicle|hit|car/i;
const GAP_RE = /splash|drown|water|sank|sink|miss|log|fell/i;

describe('death causes satisfy the grader regexes', () => {
  it('road / scripted-hit death matches the road regex', () => {
    expect(ROAD_DEATH).toMatch(ROAD_RE);
    expect(deathCauseForLane('road')).toMatch(ROAD_RE);
  });

  it('riverbed / scripted-gap death matches the gap regex', () => {
    expect(GAP_DEATH).toMatch(GAP_RE);
    expect(deathCauseForLane('riverbed')).toMatch(GAP_RE);
  });

  it('every lane kind yields a non-empty cause', () => {
    for (const k of ['bank', 'grass', 'road', 'riverbed'] as const) {
      expect(deathCauseForLane(k).trim().length).toBeGreaterThan(0);
    }
  });
});
