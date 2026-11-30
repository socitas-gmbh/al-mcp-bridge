#!/usr/bin/env node
// Publishes the built al-bridge bundle into the al-mcps plugin of claude-al-development (issue 19).
//
//   node scripts/publish-to-almcps.mjs --bundle dist/al-mcp-bridge.mjs --remote <https url|path> \
//        [--branch main] [--source-repo .]
//
// Clones the receiving repo, then runs ITS scripts/publish-bundles.mjs with this checkout's HEAD as the source
// commit and `--source-repo`, so the receiver can refuse a run for a commit older than the one already published.
// Exit code = the receiver's (0 published / unchanged / stale, 2 bad input, 3 push rejected, 4 retries exhausted);
// 1 for anything that fails here (bad input, clone). Build the bundle before: a failed build never reaches this script.
// Env: PUBLISH_GIT_TOKEN (https remotes). It reaches git only through an env-based credential helper and the
// receiver's environment: never argv, URL or a file. Output is masked.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const TOKEN = process.env.PUBLISH_GIT_TOKEN || "";
const mask = (s) => {
  let o = String(s ?? "").replace(/(:\/\/)[^/@\s]+@/g, "$1");
  if (TOKEN) o = o.split(TOKEN).join("***");
  return o;
};
const err = (s) => process.stderr.write(mask(s) + "\n");
const fail = (code, msg) => { err(`publish-to-almcps: ${msg}`); process.exit(code); };

const o = { bundle: null, remote: null, branch: "main", sourceRepo: "." };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const v = () => (i + 1 < argv.length ? argv[++i] : fail(1, `missing value for ${a}`));
  if (a === "--bundle") o.bundle = v();
  else if (a === "--remote") o.remote = v();
  else if (a === "--branch") o.branch = v();
  else if (a === "--source-repo") o.sourceRepo = v();
  else fail(1, `unknown argument ${a}`);
}
if (!o.bundle || !o.remote) fail(1, "--bundle and --remote are required");
if (o.remote.startsWith("-") || o.branch.startsWith("-")) fail(1, "--remote and --branch must not start with a dash");
if (/^[a-z][a-z0-9+.-]*:\/\/[^/]*@/i.test(o.remote)) fail(1, "--remote must not carry credentials (use PUBLISH_GIT_TOKEN)");
if (TOKEN && /^http:\/\//i.test(o.remote)) fail(1, "a token is never sent over plain http");
if (!/^[A-Za-z0-9._/-]+$/.test(o.branch)) fail(1, "invalid --branch");
const bundle = resolve(o.bundle);
if (!existsSync(bundle) || !statSync(bundle).isFile() || statSync(bundle).size === 0) fail(1, "bundle file missing or empty");
const sourceRepo = resolve(o.sourceRepo);

const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "" };
if (TOKEN) {
  let n = Number(gitEnv.GIT_CONFIG_COUNT || 0);
  for (const [k, val] of [["credential.helper", ""], ["credential.helper", '!f() { test "$1" = get && echo username=x-access-token && echo "password=$PUBLISH_GIT_TOKEN"; }; f']]) {
    gitEnv[`GIT_CONFIG_KEY_${n}`] = k; gitEnv[`GIT_CONFIG_VALUE_${n}`] = val; n++;
  }
  gitEnv.GIT_CONFIG_COUNT = String(n);
}
const git = (cwd, args) => spawnSync("git", args, { cwd, env: gitEnv, encoding: "utf8" });

const head = git(sourceRepo, ["rev-parse", "HEAD"]);
const sha = head.stdout.trim();
if (head.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) fail(1, "--source-repo has no HEAD commit");

const dir = mkdtempSync(join(tmpdir(), "almcps-"));
let code = 1;
try {
  const clone = git(tmpdir(), ["clone", "--quiet", "--depth", "1", "--single-branch", "--branch", o.branch, "--no-tags", "--", o.remote, dir]);
  if (clone.status !== 0) { err(`publish-to-almcps: clone of the receiving repo failed: ${(clone.stderr || "").trim()}`); throw null; }
  const script = join(dir, "scripts", "publish-bundles.mjs");
  if (!existsSync(script)) { err("publish-to-almcps: the receiving repo has no scripts/publish-bundles.mjs"); throw null; }
  const r = spawnSync(process.execPath, [script, "--remote", o.remote, "--branch", o.branch, "--source-commit", sha,
    "--source-name", "al-mcp-bridge", "--source-repo", sourceRepo, "--bundle", `al-bridge=${bundle}`], { env: process.env, stdio: "inherit" });
  code = r.status ?? 1;
} catch (e) {
  if (e !== null) { err(`publish-to-almcps: ${e?.message ?? e}`); }
  code = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
