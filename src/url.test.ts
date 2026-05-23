import { describe, it, expect } from 'vitest';
import {
  parseConfig,
  formatDifficultyActive,
  buildShareUrl,
  DEFAULT_LANE_SPEED,
  DEFAULT_LANE_DENSITY,
} from './url';

describe('parseConfig', () => {
  it("echoes the grader's canonical drive URL verbatim", () => {
    const c = parseConfig('?seed=hop-test-001&lane-speed=0&lane-density=0&deterministic=1&die-after=6');
    expect(c.seed).toBe('hop-test-001');
    expect(c.laneSpeed).toBe('0');       // verbatim — NOT '0.0'
    expect(c.laneDensity).toBe('0');     // verbatim
    expect(c.deterministic).toBe(true);
    expect(c.dieAfter).toBe(6);
    expect(c.sharedScore).toBeNull();
    expect(c.creator).toBe(false);
  });

  it('uses defaults when params are missing', () => {
    const c = parseConfig('');
    expect(c.laneSpeed).toBe(DEFAULT_LANE_SPEED);
    expect(c.laneDensity).toBe(DEFAULT_LANE_DENSITY);
    expect(c.deterministic).toBe(false);
    expect(c.dieAfter).toBeNull();
    expect(c.seed).toMatch(/^hop-[0-9a-f]{4}$/);
  });

  it('parses shared-score URL', () => {
    const c = parseConfig('?score=6&seed=hop-test-001');
    expect(c.sharedScore).toBe(6);
    expect(c.seed).toBe('hop-test-001');
  });

  it('treats deterministic=anything-else as off', () => {
    expect(parseConfig('?deterministic=0').deterministic).toBe(false);
    expect(parseConfig('?deterministic=true').deterministic).toBe(false);
  });

  it('rejects invalid integer values', () => {
    expect(parseConfig('?die-after=abc').dieAfter).toBeNull();
    expect(parseConfig('?die-after=-1').dieAfter).toBeNull();
    expect(parseConfig('?die-after=0').dieAfter).toBeNull();
  });
});

describe('formatDifficultyActive', () => {
  it("emits the grader's exact expected string", () => {
    const c = parseConfig('?seed=hop-test-001&lane-speed=0&lane-density=0&deterministic=1&die-after=6');
    expect(formatDifficultyActive(c)).toBe('lane-speed=0|lane-density=0|seed=hop-test-001');
  });

  it("preserves float formatting verbatim ('1.0' not '1')", () => {
    const c = parseConfig('?seed=foo&lane-speed=1.0&lane-density=0.5');
    expect(formatDifficultyActive(c)).toBe('lane-speed=1.0|lane-density=0.5|seed=foo');
  });
});

describe('buildShareUrl', () => {
  it('produces the score=N&seed=S shape the grader greps for', () => {
    const url = buildShareUrl('https://hoppers.example', '/', 6, 'hop-test-001');
    expect(url).toContain('score=6');
    expect(url).toContain('seed=hop-test-001');
    expect(url.startsWith('https://hoppers.example/')).toBe(true);
  });
});
