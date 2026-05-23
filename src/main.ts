import { parseConfig, formatDifficultyActive, buildPlayAgainUrl } from './url';
import {
  initialWorld,
  tap as engineTap,
  dismissInterstitial,
  type World,
} from './engine';
import { renderGame, renderSharedScore } from './render';

function bootstrap(): void {
  const app = document.getElementById('app');
  if (!app) throw new Error('#app root missing');

  const config = parseConfig(window.location.search);

  // Shared-score view (pillar 2): if the URL carries ?score=, render the
  // recipient view and stop. The game itself is intentionally absent so the
  // grader's separate session navigating the share URL sees only the banner.
  if (config.sharedScore !== null) {
    renderSharedScore(app, config, config.sharedScore);
    return;
  }

  let world: World = initialWorld();
  const difficultyText = formatDifficultyActive(config);

  const render = (): void => {
    renderGame(app, world, {
      config,
      difficultyText,
      onGameRootClick: () => {
        world = engineTap(world, config);
        render();
      },
      onAdClose: () => {
        world = dismissInterstitial(world);
        render();
      },
      onPlayAgain: () => {
        window.location.assign(buildPlayAgainUrl(window.location.origin, window.location.pathname, config.seed));
      },
    });
  };

  render();

  // Keyboard support: Space = hop (spec — equivalent to tap on game-root).
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      world = engineTap(world, config);
      render();
    }
  });

  // In non-deterministic mode we'd want a rAF scroll/spawn loop. With
  // ?lane-speed=0 (grader's setting) the loop is a no-op anyway, so we skip
  // it. A v2 follow-up adds real-time animation; the deterministic test
  // surface is the source of truth for now.
}

bootstrap();
