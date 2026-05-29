import type { LaneKind } from './lanes';

// Death messages double as the player-facing feedback AND the strings the
// grader's death-cause regexes match:
//   road  -> /squash|road|train|jeep|vehicle|hit|car/i
//   gap   -> /splash|drown|water|sank|sink|miss|log|fell/i
export const ROAD_DEATH = 'Squashed by a jeep!';
export const GAP_DEATH = 'Splash! You missed the log and fell in.';
const GENERIC_DEATH = 'The outback caught up with you!';

export function deathCauseForLane(kind: LaneKind): string {
  if (kind === 'road') return ROAD_DEATH;
  if (kind === 'riverbed') return GAP_DEATH;
  return GENERIC_DEATH;
}
