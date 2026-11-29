/**
 * The single-file bundle (`dist/al-mcp-bridge.mjs`, built by `npm run build`).
 * Every test runs the bundle from a lone copy: one file in a fresh temp dir
 * with no node_modules on its resolution path (copyBundleAlone throws if one
 * exists). The AL language server is a stand-in, so these run without the
 * real LS (a `node` with no arguments reads stdin as a script and exits, so LSP
 * init fails in the background; MCP stays up and the tools under test do not need the LS).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { startBridge, copyBundleAlone } from "../helpers/bridge.mjs";

let lone; // path of the lone bundle copy
let dummyLs; // stand-in language server: node itself; it spawns but never speaks LSP
let project; // AL project whose launch.json points at a closed port
const open = [];

async function start(opts) {
  const b = await startBridge({ lsPath: dummyLs, ...opts });
  open.push(b);
  return b;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

before(async () => {
  lone = copyBundleAlone();
  dummyLs = process.execPath;
  project = mkdtempSync(join(tmpdir(), "al-bridge-proj-"));
  mkdirSync(join(project, ".vscode"));
  writeFileSync(
    join(project, ".vscode", "launch.json"),
    JSON.stringify({
      configurations: [
        {
          name: "unreachable",
          type: "al",
          request: "launch",
          server: "http://127.0.0.1",
          port: await freePort(),
          serverInstance: "BC",
          authentication: "UserPassword",
          environmentType: "OnPrem",
        },
      ],
    }),
  );
});

after(async () => {
  for (const b of open) await b.close();
  if (project) rmSync(project, { recursive: true, force: true });
  if (lone) rmSync(dirname(lone), { recursive: true, force: true });
});

test("AC1: lone bundle completes the MCP handshake", { timeout: 60_000 }, async () => {
  const b = await start({ entry: lone });
  assert.equal(b.client.getServerVersion()?.name, "al-mcp-bridge");
});

test("AC2: bundled and unbundled servers list the same tools", { timeout: 60_000 }, async () => {
  const names = async (b) => (await b.client.listTools()).tools.map((t) => t.name).sort();
  const bundled = await names(await start({ entry: lone }));
  const plain = await names(await start({}));
  assert.ok(bundled.length > 0);
  assert.ok(bundled.includes("al_run_tests"));
  assert.deepEqual(bundled, plain);
});

test("AC3: al_run_tests on the lone bundle fails with a connection error", { timeout: 60_000 }, async () => {
  const env = { BC_USER: "nobody", BC_PASSWORD: randomBytes(9).toString("hex") };
  const call = async (entry) => {
    const b = await start({ entry, env });
    const res = await b.client.callTool({
      name: "al_run_tests",
      arguments: { codeunitId: 50100, projectPath: project },
    });
    return JSON.stringify(res);
  };
  const bundled = await call(lone);
  assert.doesNotMatch(bundled, /Cannot find module|MODULE_NOT_FOUND|Dynamic require|not supported/i);
  assert.match(bundled, /ECONNREFUSED|fetch failed|negotiat/i);
  // Same error class as the unbundled server, so the match above is not vacuous.
  const plain = await call(undefined);
  assert.match(plain, /ECONNREFUSED|fetch failed|negotiat/i);
});
