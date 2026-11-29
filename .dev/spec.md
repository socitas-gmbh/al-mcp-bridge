# Spec — socitas-gmbh/claude-al-development#14: al-bridge cannot ship as one versioned file

Ticket: https://github.com/socitas-gmbh/claude-al-development/issues/14 · Persona: SOCITAS AL developer
(and the al-mcps plugin that will vendor the server) · Route: spec
Code repo: `socitas-gmbh/al-mcp-bridge` (branch `feature/14-single-file-bundle-build`, target `main`).

## Problem
Today al-bridge runs only from a hand-made clone: `npm install` + `npm run build`, then `node
<clone>/dist/index.js` with `AL_BRIDGE_HOME` set. That needs `node_modules` next to the server, so it
cannot be shipped as one versioned file through plugin auto-update (parent #12). The forks are already
merged into the org repo; what is missing is a build output that runs on its own.

## Must
- M1 The build produces one server file that starts with plain `node` when no `node_modules` exists
  anywhere it could resolve from.
- M2 The bundled server compiles an AL project with the same diagnostics as the unbundled server,
  given the same AL language server (the LS itself still comes from the installed AL extension).
- M3 The bundled server offers every tool the unbundled server offers.
- M4 Every tool's own module loading works from the bundle alone, including the lazily loaded
  connection stack of `al_run_tests` (`@microsoft/signalr` loads `ws`, `eventsource`, `node-fetch` …
  through `require` at call time).
- M5 CI builds the bundle and proves the bundle acceptance criteria on Linux and Windows (Node 22, as
  CI runs today).

## Must not
- N1 The unbundled server (`node dist/index.js`, today's consumer path) and the existing unit and e2e
  suites keep working unchanged.
- N2 No silent fallback to a multi-file layout: if a dependency turns out to block single-file
  bundling, the build stops and asks the owner instead.

## Acceptance
- AC1 WHEN the build runs THE SYSTEM SHALL emit a single server file that, copied alone into a
  directory with no `node_modules` on its resolution path, starts under `node` and completes the MCP
  handshake. (covers M1) — route: test_cmd
- AC2 WHEN the bundled server and the unbundled server are asked for their tool list THE SYSTEM SHALL
  return the same set of tool names. (covers M3) — route: test_cmd
- AC3 WHEN the bundled server, started from a copy with no `node_modules`, runs `al_run_tests` against
  an unreachable host THE SYSTEM SHALL fail with a connection error and never with a module-not-found
  error. (covers M4) — route: test_cmd
- AC4 WHEN the bundle starts with a valid AL language server path THE SYSTEM SHALL compile a sample AL
  project with the same diagnostics as the unbundled server. (covers M2) — route: test_cmd (e2e, needs
  the AL LS; CI installs it, locally `npm run install:al-ls`)
- AC5 WHEN the CI workflow definition is read THE SYSTEM SHALL show a job that, on both ubuntu and
  windows, builds the bundle and runs the checks of AC1–AC4. (covers M5) — route: test_cmd (a test
  reads the workflow definition; the PR's CI run is supporting evidence, not the proof)
- AC6 WHEN the change is complete THE SYSTEM SHALL keep `npm run build`, `npm run typecheck`,
  `npm run test:unit` and `npm run test:e2e` green on the unbundled server. (covers N1, kind: preserve)
  — route: test_cmd

## Out of scope
- Vendoring the bundle into `al-mcps`, publishing it as a release or CI artifact for other repos (next
  ticket).
- Merging the forks (done) and pointing the old repos' READMEs to the new home (owner dropped).
- Proving the `engines` floor (Node 20); it stays declared.
- Shipping or bundling the AL language server.

## Open (implementer's call)
- Bundler, output path and file name, whether `npm run build` or a separate script emits the bundle,
  and whether `bin`/`start` point to it.
- How the tool-list and run_tests checks obtain an LS path when they need one (dummy vs real).
- README wording for building and running the bundle.
