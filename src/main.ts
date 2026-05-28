import "./styles.css";
import { parseParams, randomSeed } from "./params.js";
import { Game } from "./game.js";

const mount = document.getElementById("app");
if (mount) {
  // One stable seed per load when ?seed is absent.
  const params = parseParams(window.location.search, randomSeed());
  // eslint-disable-next-line no-new
  new Game(params, mount);
}
