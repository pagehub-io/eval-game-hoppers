// Replays the eval-game-hoppers FixtureBundle against a live pagehub-browser,
// asserting every evaluation exactly as the grader would.
//
// Usage:
//   node scripts/run-fixture.mjs
// Env overrides:
//   BROWSER_URL  (default http://localhost:4010)  -> the pagehub-browser API
//   APP_URL      (default http://host.docker.internal:8005) -> URL the browser loads
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BROWSER_URL = process.env.BROWSER_URL || "http://localhost:4010";
const APP_URL = process.env.APP_URL || "http://host.docker.internal:8005";

function jsonPath(obj, path) {
  // Supports the trivial "$.foo" form used by the fixture.
  const key = path.replace(/^\$\./, "");
  return obj == null ? undefined : obj[key];
}

function subst(str, vars) {
  return str
    .replaceAll("{{pagehub-browser_url}}", BROWSER_URL)
    .replaceAll("{{eval-game-hoppers_url}}", APP_URL)
    .replaceAll("{{SID}}", vars.SID ?? "");
}

async function main() {
  const fixture = JSON.parse(await readFile(join(__dirname, "fixture.json"), "utf8"));
  const vars = {};
  let pass = 0;
  let fail = 0;
  const failures = [];

  for (const req of fixture.requests) {
    const url = subst(req.url, vars);
    const init = { method: req.method, headers: { "content-type": "application/json" } };
    if (req.body !== undefined) {
      init.body = subst(JSON.stringify(req.body), vars);
    }

    let status = 0;
    let rawText = "";
    let parsed = null;
    try {
      const res = await fetch(url, init);
      status = res.status;
      rawText = await res.text();
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    } catch (err) {
      rawText = `FETCH ERROR: ${err.message}`;
    }

    // Capture variables (e.g. session id) for later requests.
    if (req.capture && parsed) {
      for (const [name, path] of Object.entries(req.capture)) {
        vars[name] = jsonPath(parsed, path);
      }
    }

    for (const ev of req.evaluations) {
      let ok = false;
      let detail = "";
      if (ev.kind === "status_eq") {
        ok = status === ev.config.expected;
        detail = `status ${status} (want ${ev.config.expected})`;
      } else if (ev.kind === "json_path_eq") {
        const actual = jsonPath(parsed, ev.config.path);
        ok = actual === ev.config.expected;
        detail = `${ev.config.path}=${JSON.stringify(actual)} (want ${JSON.stringify(ev.config.expected)})`;
      } else if (ev.kind === "body_contains") {
        ok = rawText.includes(ev.config.needle);
        detail = `body ${ok ? "contains" : "missing"} "${ev.config.needle}"`;
      } else {
        detail = `unknown kind ${ev.kind}`;
      }

      if (ok) {
        pass++;
        console.log(`  PASS  ${ev.name}`);
      } else {
        fail++;
        const line = `  FAIL  ${ev.name} :: ${detail}`;
        console.log(line);
        failures.push({ request: req.name, eval: ev.name, detail, status, body: rawText.slice(0, 300) });
      }
    }
  }

  console.log(`\n=== ${pass} passed, ${fail} failed of ${pass + fail} ===`);
  if (failures.length) {
    console.log("\n--- FAILURE DETAIL ---");
    for (const f of failures) {
      console.log(`[${f.request}] ${f.eval}\n   ${f.detail}\n   body: ${f.body}\n`);
    }
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
