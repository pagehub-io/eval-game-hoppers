import "./styles.css";
import { parseParams } from "./params";
import { Game } from "./game";

function boot(): void {
  const app = document.getElementById("app");
  if (!app) throw new Error("#app root not found");

  const params = parseParams(location.search);

  // Creator panel two-way binds to the URL hash; restore those values on load
  // so a reload preserves the creator's tweaks (?creator=1#lane-speed=..&..).
  if (params.creator && location.hash.length > 1) {
    const h = new URLSearchParams(location.hash.slice(1));
    const ls = h.get("lane-speed");
    const ld = h.get("lane-density");
    if (ls !== null && Number.isFinite(parseFloat(ls))) {
      params.laneSpeedRaw = ls;
      params.laneSpeed = Math.max(0, parseFloat(ls));
    }
    if (ld !== null && Number.isFinite(parseFloat(ld))) {
      params.laneDensityRaw = ld;
      params.laneDensity = Math.min(1, Math.max(0, parseFloat(ld)));
    }
  }

  const game = new Game(app, params);
  game.mount();
}

boot();
