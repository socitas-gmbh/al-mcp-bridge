/**
 * scripts/publish-to-almcps.mjs, against a stub receiver in a local bare repo (the real receiving script is
 * checked in claude-al-development). Covers what this repo owns: AC1 (right arguments to the receiver),
 * AC2 (every failure ends non-zero), AC10 (the token only in the receiver's environment).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { REPO_ROOT } from "../helpers/bridge.mjs";

const SCRIPT = resolve(REPO_ROOT, "scripts", "publish-to-almcps.mjs");
const ENV = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
  GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: ENV, encoding: "utf8" }).trim();

const STUB = `import { writeFileSync } from "node:fs";
writeFileSync(process.env.STUB_OUT, JSON.stringify({ argv: process.argv.slice(2), token: process.env.PUBLISH_GIT_TOKEN ?? null }));
process.stdout.write("stub ran\\n");
process.exit(Number(process.env.STUB_EXIT ?? 0));
`;

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "p2a-"));
  const receiver = join(root, "receiver");
  mkdirSync(join(receiver, "scripts"), { recursive: true });
  writeFileSync(join(receiver, "scripts", "publish-bundles.mjs"), STUB);
  git(root, "init", "-q", "-b", "main", receiver);
  git(receiver, "add", "-A"); git(receiver, "commit", "-q", "-m", "seed");
  const bare = join(root, "receiver.git");
  git(root, "clone", "-q", "--bare", receiver, bare);
  const src = join(root, "src");
  mkdirSync(src);
  git(root, "init", "-q", "-b", "main", src);
  writeFileSync(join(src, "f"), "1");
  git(src, "add", "-A"); git(src, "commit", "-q", "-m", "c1");
  const bundle = join(root, "bundle.mjs");
  writeFileSync(bundle, "// bundle\n");
  const out = join(root, "stub-out.json");
  const tmpLeft = () => readdirSync(tmpdir()).filter((n) => n.startsWith("almcps-")).length;
  const run = (args, env = {}) => spawnSync(process.execPath, [SCRIPT, ...args], { env: { ...ENV, STUB_OUT: out, ...env }, encoding: "utf8" });
  return { root, bare, src, bundle, out, run, sha: git(src, "rev-parse", "HEAD"), tmpLeft, done: () => rmSync(root, { recursive: true, force: true }) };
}

test("AC1: the receiver gets the al-bridge bundle, source name al-mcp-bridge, the full HEAD sha and --source-repo", () => {
  const f = fixture();
  try {
    const r = f.run(["--bundle", f.bundle, "--remote", f.bare, "--source-repo", f.src]);
    assert.equal(r.status, 0, r.stderr);
    const { argv } = JSON.parse(readFileSync(f.out, "utf8"));
    const at = (flag) => argv[argv.indexOf(flag) + 1];
    assert.match(f.sha, /^[0-9a-f]{40}$/);
    assert.equal(at("--source-commit"), f.sha);
    assert.equal(at("--source-name"), "al-mcp-bridge");
    assert.equal(at("--source-repo"), f.src);
    assert.equal(at("--remote"), f.bare);
    assert.equal(at("--bundle"), `al-bridge=${f.bundle}`);
  } finally { f.done(); }
});

test("AC2: a missing or empty bundle ends non-zero without cloning or running the receiver", () => {
  const f = fixture();
  try {
    assert.notEqual(f.run(["--bundle", join(f.root, "nope.mjs"), "--remote", f.bare, "--source-repo", f.src]).status, 0);
    writeFileSync(join(f.root, "empty.mjs"), "");
    assert.notEqual(f.run(["--bundle", join(f.root, "empty.mjs"), "--remote", f.bare, "--source-repo", f.src]).status, 0);
    assert.ok(!existsSync(f.out), "receiver never ran");
  } finally { f.done(); }
});

test("AC2: the receiver's exit codes 1, 2, 3 and 4 are the run's exit code", () => {
  const f = fixture();
  try {
    for (const code of [1, 2, 3, 4]) {
      const r = f.run(["--bundle", f.bundle, "--remote", f.bare, "--source-repo", f.src], { STUB_EXIT: String(code) });
      assert.equal(r.status, code);
    }
  } finally { f.done(); }
});

test("AC2: an unreachable receiving repo fails the run", () => {
  const f = fixture();
  try {
    const before = f.tmpLeft();
    const r = f.run(["--bundle", f.bundle, "--remote", join(f.root, "missing.git"), "--source-repo", f.src]);
    assert.notEqual(r.status, 0);
    assert.ok(!existsSync(f.out));
    assert.equal(f.tmpLeft(), before, "no temp clone left behind");
  } finally { f.done(); }
});

test("AC10: the token reaches the receiver's environment only, never its argv, stdout or stderr", () => {
  const f = fixture();
  try {
    const TOKEN = "ghp_SECRETTOKENVALUE123";
    const r = f.run(["--bundle", f.bundle, "--remote", f.bare, "--source-repo", f.src], { PUBLISH_GIT_TOKEN: TOKEN });
    assert.equal(r.status, 0, r.stderr);
    const seen = JSON.parse(readFileSync(f.out, "utf8"));
    assert.equal(seen.token, TOKEN);
    assert.ok(!JSON.stringify(seen.argv).includes(TOKEN));
    assert.ok(!r.stdout.includes(TOKEN) && !r.stderr.includes(TOKEN));
  } finally { f.done(); }
});

test("AC10: a remote carrying credentials, or a token over plain http, is refused before anything runs", () => {
  const f = fixture();
  try {
    assert.notEqual(f.run(["--bundle", f.bundle, "--remote", "https://user:pw@example.invalid/r.git", "--source-repo", f.src]).status, 0);
    assert.notEqual(f.run(["--bundle", f.bundle, "--remote", "http://example.invalid/r.git", "--source-repo", f.src], { PUBLISH_GIT_TOKEN: "x" }).status, 0);
    assert.ok(!existsSync(f.out));
  } finally { f.done(); }
});
