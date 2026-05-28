import './style.css';
import { GameModel, parseParams, difficultyText, buildShareUrl, Params } from './game';
import { LANES_AHEAD, LANES_BEHIND, VISIBLE_LANES, Obstacle } from './lanes';

const SPECIES = 'kangaroo';

const LANE_GLYPH: Record<string, string> = {
  bank: '🌾',
  grass: '🌿',
  road: '',
  riverbed: ''
};

const SHELL = `
  <header class="hud">
    <div class="brand"><span class="brand-mark">🦘</span> Outback Hopper</div>
    <div class="score-block">
      <div class="score-cap">LANES CROSSED</div>
      <div data-testid="score" class="score">0</div>
    </div>
    <a data-testid="share-url" class="btn btn-share" data-url="" href="#" rel="noopener noreferrer">
      <span class="btn-ico" aria-hidden="true">↗</span><span>Share</span>
    </a>
  </header>

  <div data-testid="game-root" data-game-state="playing" class="game-root">
    <div class="lanes" id="hop-lanes"></div>
    <div data-testid="player" class="player" data-hopper-species="${SPECIES}" data-current-lane="0" data-player-x="50">
      <span class="player-glyph" aria-hidden="true">🦘</span>
      <span class="player-shadow" aria-hidden="true"></span>
    </div>
    <div data-testid="hop" class="hop-zone"><span class="hop-pulse">TAP TO HOP ▲</span></div>
    <div class="playfield-overlay" id="hop-overlay" hidden>
      <div class="go-title">WIPEOUT</div>
      <div data-testid="death-cause" class="death-cause"></div>
      <div data-testid="restart-hint" class="restart-hint">Tap anywhere to play again</div>
    </div>
  </div>

  <footer class="dock" id="hop-dock"></footer>

  <div data-testid="difficulty-active" class="sr-only" id="hop-difficulty"></div>
  <div data-testid="game-state" class="sr-only" id="hop-state-echo">playing</div>

  <div class="shared-screen" id="hop-shared" hidden></div>
  <aside data-testid="creator-panel" class="creator-panel" id="hop-creator" hidden></aside>
`;

class HopperApp {
  private readonly app: HTMLElement;
  private readonly params: Params;
  private readonly model: GameModel;

  private gameRoot!: HTMLElement;
  private lanesEl!: HTMLElement;
  private playerEl!: HTMLElement;
  private scoreEl!: HTMLElement;
  private shareEl!: HTMLAnchorElement;
  private difficultyEl!: HTMLElement;
  private stateEcho!: HTMLElement;
  private dock!: HTMLElement;
  private overlay!: HTMLElement;
  private deathCauseEl!: HTMLElement;
  private sharedScreen!: HTMLElement;
  private creatorEl!: HTMLElement;

  private obEls: { ob: Obstacle; el: HTMLElement }[] = [];
  private rafId: number | null = null;
  private lastTs = 0;
  private interstitialDismissed = false;
  private sharedActive = false;
  private readonly loop: (ts: number) => void;

  constructor(app: HTMLElement, params: Params) {
    this.app = app;
    this.params = params;
    this.model = new GameModel(params);
    this.sharedActive = params.sharedScore !== null;
    this.loop = this.frame.bind(this);
    this.mount();
  }

  private mount(): void {
    this.app.innerHTML = SHELL;
    this.gameRoot = this.q('[data-testid="game-root"]');
    this.lanesEl = this.q('#hop-lanes');
    this.playerEl = this.q('[data-testid="player"]');
    this.scoreEl = this.q('[data-testid="score"]');
    this.shareEl = this.q('[data-testid="share-url"]') as HTMLAnchorElement;
    this.difficultyEl = this.q('#hop-difficulty');
    this.stateEcho = this.q('#hop-state-echo');
    this.dock = this.q('#hop-dock');
    this.overlay = this.q('#hop-overlay');
    this.deathCauseEl = this.q('[data-testid="death-cause"]');
    this.sharedScreen = this.q('#hop-shared');
    this.creatorEl = this.q('[data-testid="creator-panel"]');

    this.difficultyEl.textContent = difficultyText(this.params);

    if (this.params.creator) this.buildCreator();

    this.layout();

    // Single input path: tap anywhere on the playfield (clicks on the hop zone,
    // lanes, player and the game-over overlay all bubble here), or press Space.
    this.gameRoot.addEventListener('click', () => this.onTap());
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
        e.preventDefault();
        this.onTap();
      }
    });

    if (this.sharedActive) {
      this.showSharedScreen();
    } else if (!this.params.deterministic) {
      this.startLoop();
    }
  }

  private q<T extends HTMLElement>(sel: string): T {
    const el = this.app.querySelector(sel);
    if (!el) throw new Error(`missing element: ${sel}`);
    return el as T;
  }

  // ---- input -------------------------------------------------------------

  private onTap(): void {
    if (this.sharedActive) return;
    if (this.model.state === 'game-over') {
      this.model.restart();
      this.interstitialDismissed = false;
      this.layout();
      if (!this.params.deterministic) this.startLoop();
      return;
    }
    this.model.hop(performance.now());
    this.layout();
    if (
      this.model.getState() === 'playing' &&
      !this.params.deterministic &&
      this.rafId === null
    ) {
      this.startLoop();
    }
  }

  // ---- real-time loop ----------------------------------------------------

  private startLoop(): void {
    if (this.rafId !== null || this.params.deterministic) return;
    this.lastTs = 0;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private frame(ts: number): void {
    this.rafId = null;
    if (this.params.deterministic || this.sharedActive) return;
    if (this.model.getState() !== 'playing') return;
    const dt = this.lastTs ? Math.min(ts - this.lastTs, 64) : 16;
    this.lastTs = ts;
    this.model.tick(dt, ts);
    if (this.model.getState() === 'game-over') {
      this.layout();
      return;
    }
    this.paint();
    this.rafId = requestAnimationFrame(this.loop);
  }

  // ---- rendering ---------------------------------------------------------

  private layout(): void {
    this.gameRoot.setAttribute('data-game-state', this.model.state);
    this.stateEcho.textContent = this.model.state;
    this.scoreEl.textContent = String(this.model.score);

    const url = buildShareUrl(location.origin, this.model.score, this.params.seed);
    this.shareEl.setAttribute('data-url', url);
    this.shareEl.setAttribute('href', url);

    this.renderLanes();
    this.renderPlayer();
    this.renderOverlay();
    this.renderDock();
  }

  private renderLanes(): void {
    this.lanesEl.replaceChildren();
    this.obEls = [];
    // Top of the screen = furthest lane ahead; bottom = lanes already passed.
    for (let rel = LANES_AHEAD; rel >= -LANES_BEHIND; rel--) {
      const abs = this.model.lane + rel;
      const lane = this.model.getLane(abs);

      const laneEl = document.createElement('div');
      laneEl.className = `lane lane-${lane.kind}`;
      laneEl.setAttribute('data-testid', `lane-${rel}`);
      laneEl.setAttribute('data-lane-kind', lane.kind);

      const glyph = LANE_GLYPH[lane.kind];
      if (glyph) {
        const deco = document.createElement('span');
        deco.className = 'lane-deco';
        deco.setAttribute('aria-hidden', 'true');
        deco.textContent = glyph;
        laneEl.appendChild(deco);
      }
      if (lane.kind === 'road') laneEl.appendChild(this.dashes());

      lane.obstacles.forEach((ob, n) => {
        const obEl = document.createElement('div');
        obEl.className = `obstacle obstacle-${ob.kind}`;
        obEl.setAttribute('data-testid', `obstacle-${rel}-${n}`);
        obEl.setAttribute('data-obstacle-kind', ob.kind);
        obEl.setAttribute('data-width-pct', String(Math.round(ob.widthPct)));
        obEl.style.width = `${ob.widthPct}%`;
        obEl.style.left = `${ob.x}%`;
        obEl.textContent = ob.kind === 'log' ? '🪵' : '🛻';
        laneEl.appendChild(obEl);
        this.obEls.push({ ob, el: obEl });
      });

      this.lanesEl.appendChild(laneEl);
    }
  }

  private dashes(): HTMLElement {
    const d = document.createElement('span');
    d.className = 'road-dashes';
    d.setAttribute('aria-hidden', 'true');
    return d;
  }

  private renderPlayer(): void {
    const slotFromTop = LANES_AHEAD; // rel 0 sits this many rows from the top
    const topPct = ((slotFromTop + 0.5) / VISIBLE_LANES) * 100;
    this.playerEl.style.top = `${topPct}%`;
    this.playerEl.style.left = `${this.model.playerX}%`;
    this.playerEl.setAttribute('data-current-lane', String(this.model.lane));
    this.playerEl.setAttribute('data-player-x', String(Math.round(this.model.playerX)));
    this.playerEl.classList.toggle('player-dead', this.model.state === 'game-over');
  }

  private paint(): void {
    for (const { ob, el } of this.obEls) el.style.left = `${ob.x}%`;
    this.playerEl.style.left = `${this.model.playerX}%`;
    this.playerEl.setAttribute('data-player-x', String(Math.round(this.model.playerX)));
  }

  private renderOverlay(): void {
    if (this.model.state === 'game-over') {
      this.overlay.hidden = false;
      this.deathCauseEl.textContent = this.model.deathCause || 'Wiped out!';
    } else {
      this.overlay.hidden = true;
      this.deathCauseEl.textContent = '';
    }
  }

  private renderDock(): void {
    this.dock.replaceChildren();
    if (this.model.state === 'playing') {
      this.dock.className = 'dock dock-playing';
      const banner = document.createElement('div');
      banner.setAttribute('data-testid', 'ad-slot-banner');
      banner.className = 'ad-banner';
      banner.textContent = 'AD SLOT (320x50 banner)';
      this.dock.appendChild(banner);
      return;
    }

    // game-over
    this.dock.className = 'dock dock-over';
    if (!this.interstitialDismissed) {
      const inter = document.createElement('div');
      inter.setAttribute('data-testid', 'ad-slot-interstitial');
      inter.className = 'ad-interstitial';

      const close = document.createElement('button');
      close.setAttribute('data-testid', 'ad-close');
      close.className = 'ad-close';
      close.type = 'button';
      close.textContent = 'Close ad ✕';
      close.addEventListener('click', (e) => {
        e.stopPropagation();
        this.interstitialDismissed = true;
        this.renderDock();
      });

      const label = document.createElement('div');
      label.className = 'ad-rect-label';
      label.textContent = 'AD SLOT (300x250 medium rectangle)';

      inter.appendChild(close);
      inter.appendChild(label);
      this.dock.appendChild(inter);
    } else {
      const thanks = document.createElement('div');
      thanks.className = 'ad-dismissed';
      thanks.textContent = 'Thanks for supporting free play!';
      this.dock.appendChild(thanks);
    }

    this.dock.appendChild(this.makePlayButton('Play again'));
  }

  private makePlayButton(label: string): HTMLButtonElement {
    const play = document.createElement('button');
    play.setAttribute('data-testid', 'play');
    play.className = 'btn btn-play';
    play.type = 'button';
    play.textContent = label;
    play.addEventListener('click', (e) => {
      e.stopPropagation();
      this.startFresh();
    });
    return play;
  }

  private startFresh(): void {
    this.sharedActive = false;
    this.sharedScreen.hidden = true;
    this.interstitialDismissed = false;
    this.model.restart();
    this.layout();
    if (!this.params.deterministic) this.startLoop();
  }

  // ---- shared-score landing ---------------------------------------------

  private showSharedScreen(): void {
    const score = this.params.sharedScore ?? 0;
    this.sharedScreen.replaceChildren();
    this.sharedScreen.className = 'shared-screen';
    this.sharedScreen.hidden = false;

    const card = document.createElement('div');
    card.className = 'shared-card';

    const emoji = document.createElement('div');
    emoji.className = 'shared-emoji';
    emoji.textContent = '🦘';

    const banner = document.createElement('div');
    banner.setAttribute('data-testid', 'shared-score-banner');
    banner.className = 'shared-banner';
    banner.textContent = `You scored ${score} on seed ${this.params.seed}`;

    const sub = document.createElement('div');
    sub.className = 'shared-sub';
    sub.textContent = 'Think you can beat it? Same dunes, same obstacles.';

    card.appendChild(emoji);
    card.appendChild(banner);
    card.appendChild(sub);
    card.appendChild(this.makePlayButton('Play this seed'));
    this.sharedScreen.appendChild(card);
  }

  // ---- creator panel -----------------------------------------------------

  private buildCreator(): void {
    this.difficultyEl.classList.remove('sr-only');
    this.difficultyEl.classList.add('difficulty-visible');
    this.creatorEl.hidden = false;
    this.creatorEl.replaceChildren();

    const title = document.createElement('h2');
    title.className = 'creator-title';
    title.textContent = 'Creator controls';
    this.creatorEl.appendChild(title);

    this.creatorEl.appendChild(
      this.slider('lane-speed', 'laneSpeedRaw', this.params.laneSpeed, 0, 3, 0.1)
    );
    this.creatorEl.appendChild(
      this.slider('lane-density', 'laneDensityRaw', this.params.laneDensity, 0, 1, 0.05)
    );
  }

  private slider(
    paramName: 'lane-speed' | 'lane-density',
    rawField: 'laneSpeedRaw' | 'laneDensityRaw',
    value: number,
    min: number,
    max: number,
    step: number
  ): HTMLElement {
    const wrap = document.createElement('label');
    wrap.className = 'creator-row';

    const name = document.createElement('span');
    name.className = 'creator-name';
    name.textContent = paramName;

    const out = document.createElement('span');
    out.className = 'creator-val';
    out.textContent = String(value);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);

    input.addEventListener('input', () => {
      const raw = input.value;
      out.textContent = raw;
      this.params[rawField] = raw;
      if (paramName === 'lane-speed') this.params.laneSpeed = Math.max(0, Number(raw));
      else this.params.laneDensity = Math.max(0, Math.min(1, Number(raw)));
      this.difficultyEl.textContent = difficultyText(this.params);
      this.syncUrl();
      this.startFresh();
    });

    wrap.appendChild(name);
    wrap.appendChild(input);
    wrap.appendChild(out);
    return wrap;
  }

  private syncUrl(): void {
    const q = new URLSearchParams(location.search);
    q.set('lane-speed', this.params.laneSpeedRaw);
    q.set('lane-density', this.params.laneDensityRaw);
    q.set('seed', this.params.seed);
    q.set('creator', '1');
    history.replaceState(null, '', `${location.pathname}?${q.toString()}`);
  }
}

const root = document.getElementById('app');
if (root) {
  new HopperApp(root, parseParams(location.search));
}
