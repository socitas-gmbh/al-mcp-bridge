/**
 * The publish job of .github/workflows/test.yml, by text (no YAML dependency, like ci-workflow.test.mjs).
 * AC5: no publish unless the tests are green. AC2: a failed build ends the job. AC10: the token never reaches
 * a pull request or fork run and appears only as a secret reference.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { REPO_ROOT } from "../helpers/bridge.mjs";

const raw = readFileSync(resolve(REPO_ROOT, ".github", "workflows", "test.yml"), "utf8");
const lines = raw.split("\n").filter((l) => !/^\s*#/.test(l));
const workflow = lines.join("\n");

function jobBlock(name) {
  const section = workflow.split(/^jobs:\s*$/m)[1] ?? "";
  return section.split(/^  (?=[A-Za-z0-9_-]+:\s*$)/m).find((p) => p.startsWith(`${name}:`)) ?? "";
}
const publish = jobBlock("publish");
const e2e = jobBlock("e2e");

test("AC5: the publish job needs the e2e job and runs on a push to main only", () => {
  assert.ok(publish, "no publish job");
  assert.match(publish, /^\s+needs:\s*e2e\s*$/m);
  assert.match(publish, /^\s+if:\s*github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'\s*$/m);
});

test("AC5: the tests it depends on cannot be failure-tolerant", () => {
  assert.doesNotMatch(e2e, /continue-on-error/);
  assert.doesNotMatch(publish, /\bif:\s*.*\b(always|failure|cancelled)\(\)/, "publish must not run after a failure");
});

test("AC2: the bundle build is its own step before the publish step and may not fail silently", () => {
  assert.doesNotMatch(publish, /continue-on-error/);
  const build = publish.search(/run:\s*npm run build:bundle\b/);
  const pub = publish.search(/run:\s*node scripts\/publish-to-almcps\.mjs\b/);
  assert.ok(build >= 0 && pub > build, "build:bundle must precede the publish step");
  assert.doesNotMatch(publish, /\|\|\s*true/);
});

test("AC10: no pull_request_target, and the workflow itself only reads contents", () => {
  assert.doesNotMatch(workflow, /pull_request_target/);
  assert.match(workflow, /^permissions:\s*\n\s+contents:\s*read\s*$/m);
  assert.match(publish, /persist-credentials:\s*false/);
});

test("AC10: the secret is referenced exactly once, in the env of the publish step, and in no run line or URL", () => {
  const refs = workflow.match(/\$\{\{\s*secrets\.[A-Za-z0-9_]+\s*\}\}/g) ?? [];
  assert.deepEqual(refs.map((r) => r.replace(/\s+/g, "")), ["${{secrets.ALMCPS_PUBLISH_TOKEN}}"]);
  assert.match(publish, /^\s+env:\s*\n\s+PUBLISH_GIT_TOKEN:\s*\$\{\{\s*secrets\.ALMCPS_PUBLISH_TOKEN\s*\}\}\s*$/m);
  assert.doesNotMatch(e2e, /secrets\./);
  for (const l of lines) {
    if (/^\s*(-\s*)?run:/.test(l)) assert.doesNotMatch(l, /secrets\.|PUBLISH_GIT_TOKEN|ghp_|github_pat_/, l);
    assert.doesNotMatch(l, /https?:\/\/[^\s/]*@/, `credentials in a URL: ${l}`);
  }
});

test("AC10: the publish job runs the wrapper, not an inline git or curl with the token", () => {
  assert.doesNotMatch(publish, /\b(curl|wget)\b/);
  assert.doesNotMatch(publish, /\bgit\s+(push|clone|remote)\b/);
});

test("AC1: the publish step builds the al-mcp-bridge bundle into claude-al-development from this checkout", () => {
  const step = publish.split("\n").find((l) => /run:\s*node scripts\/publish-to-almcps\.mjs/.test(l)) ?? "";
  assert.match(step, /--bundle dist\/al-mcp-bridge\.mjs\b/);
  assert.match(step, /--remote https:\/\/github\.com\/socitas-gmbh\/claude-al-development\.git\b/);
  assert.match(step, /--source-repo \.(\s|$)/);
});
