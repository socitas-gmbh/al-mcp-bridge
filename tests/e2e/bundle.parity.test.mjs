/**
 * AC4: the single-file bundle (run as a lone copy, no node_modules) produces
 * the same diagnostics for the analyzers-sanity fixture as the unbundled
 * server, with the real AL language server. The two servers run one after the
 * other so they never share the fixture's workspace state at the same time.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, rmSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { startBridge, fixturePath, waitFor, copyBundleAlone } from "../helpers/bridge.mjs";

const FIXTURE = fixturePath("analyzers-sanity");
const FILES = readdirSync(join(FIXTURE, "src"))
  .filter((f) => f.endsWith(".al"))
  .sort()
  .map((f) => join(FIXTURE, "src", f));
// A compiler error the fixture always raises, whichever analyzers the AL
// install ships (see diagnostics.analyzers.test.mjs); proves the lists are not
// both empty. Everything else is compared as-is, whatever analyzers are loaded.
const KNOWN_CODE = "AL0305";

async function collect(entry) {
  const bridge = await startBridge({ workspace: FIXTURE, entry });
  try {
    const snapshot = async () => {
      const rows = [];
      for (const file of FILES) {
        const res = await bridge.callTool("al_get_diagnostics", { file, waitForFresh: true });
        for (const d of res.parsed?.diagnostics ?? []) {
          rows.push(
            JSON.stringify({
              file: relative(FIXTURE, file).split("\\").join("/"),
              code: d.code,
              severity: d.severity,
              range: d.range,
              message: d.message,
            }),
          );
        }
      }
      return rows.sort();
    };
    // Analyzer results arrive asynchronously: wait for two identical snapshots
    // in a row that contain the known code.
    let previous = null;
    return await waitFor(
      async () => {
        const rows = await snapshot();
        const text = rows.join("\n");
        const stable = previous !== null && previous === text;
        previous = text;
        return stable && text.includes(`"code":"${KNOWN_CODE}"`) ? rows : null;
      },
      { timeoutMs: 150_000, intervalMs: 500, label: "fixture diagnostics" },
    );
  } finally {
    await bridge.close();
  }
}

test("AC4: bundle and unbundled server report the same diagnostics", { timeout: 300_000 }, async () => {
  const lone = copyBundleAlone();
  try {
    const bundled = await collect(lone);
    const plain = await collect(undefined);
    assert.ok(bundled.length > 0);
    assert.deepEqual(bundled, plain);
  } finally {
    rmSync(dirname(lone), { recursive: true, force: true });
  }
});
