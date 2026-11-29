/**
 * AC5: the CI workflow definition shows one job that, on both ubuntu and
 * windows, builds the single-file bundle and runs the checks of AC1-AC4
 * (the bundle unit tests and the bundle parity e2e test, which the unit and
 * e2e npm scripts pick up by glob). Text matching on purpose: no YAML
 * dependency for a file this regular.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { REPO_ROOT } from "../helpers/bridge.mjs";

const workflow = readFileSync(resolve(REPO_ROOT, ".github", "workflows", "test.yml"), "utf8")
  .split("\n")
  .filter((l) => !/^\s*#/.test(l)) // a commented-out step is not a step
  .join("\n");
const pkg = JSON.parse(readFileSync(resolve(REPO_ROOT, "package.json"), "utf8"));

/** Split the `jobs:` section into { name, body } blocks (2-space-indented keys). */
function jobs() {
  const section = workflow.split(/^jobs:\s*$/m)[1] ?? "";
  const parts = section.split(/^  (?=[A-Za-z0-9_-]+:\s*$)/m).filter((p) => p.trim());
  return parts.map((p) => ({ name: p.split(":")[0], body: p }));
}

test("AC5: one job builds the bundle and runs the bundle checks on ubuntu and windows", () => {
  const job = jobs().find(
    (j) => /ubuntu-latest/.test(j.body) && /windows-latest/.test(j.body) && /matrix/.test(j.body),
  );
  assert.ok(job, "no matrix job lists both ubuntu-latest and windows-latest");
  assert.match(job.body, /runs-on:\s*\$\{\{\s*matrix\.os\s*\}\}/);

  const at = (re) => job.body.search(re);
  const build = at(/run:\s*npm run build:bundle\b/);
  const unit = at(/run:\s*npm run test:unit\b/);
  const e2e = at(/run:\s*npm run test:e2e\b/);
  assert.ok(build >= 0, "job has no `npm run build:bundle` step");
  assert.ok(unit > build, "unit tests (AC1-AC3) must run after the bundle build");
  assert.ok(e2e > build, "e2e tests (AC4) must run after the bundle build");
});

test("AC5: the scripts the job runs reach the bundle checks", () => {
  assert.equal(typeof pkg.scripts["build:bundle"], "string");
  assert.match(pkg.scripts["build"], /build-bundle\.mjs/);
  assert.match(pkg.scripts["test:unit"], /tests\/unit\/\*\*\/\*\.test\.mjs/);
  assert.match(pkg.scripts["test:e2e"], /tests\/e2e\/\*\*\/\*\.test\.mjs/);
  assert.ok(existsSync(resolve(REPO_ROOT, "tests", "unit", "bundle.test.mjs")));
  assert.ok(existsSync(resolve(REPO_ROOT, "tests", "e2e", "bundle.parity.test.mjs")));
});
