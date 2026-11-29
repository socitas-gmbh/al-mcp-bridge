# Conversation 14

## Triage
- Blockers: none (issue_dependencies_summary blocked_by 0).
- Scope: work is in socitas-gmbh/al-mcp-bridge, not the issue repo; owner chose a fresh clone (~/so-vm/al-mcp-bridge-org), judge DECIDE 0.88.
- Owner dropped AC1 and AC5.

## Routing
- Route: spec (a single-file bundle build changes how the server ships; AC3 needs a real AL server).
- Design model: opus.

## Design session (2026-11-29, opus)
- §0a recheck: no new ticket input since 2026-11-29T18:55:04Z.
- Pack gate: exit 30 (non-AL, node). Floor = non-al.md §8.
- Remaining ACs from the ticket: AC2 (bundle starts with node, no node_modules), AC3 (bundle compiles a sample project with the same diagnostics as unbundled), AC4 (fallback doc if bundling impossible).
- Evidence:
  - Runtime deps are pure JS (`package.json`: signalr, MCP SDK, vscode-jsonrpc, vscode-languageserver-protocol, zod). ws's bufferutil/utf-8-validate are optional peers. No native dependency found.
  - `@microsoft/signalr` 10.0.0 loads ws, eventsource, node-fetch, tough-cookie, fetch-cookie, abort-controller lazily via `require` (`dist/esm/HttpConnection.js:36-38`, `FetchHttpClient.js:16-38`), used by `src/tools/runTests.ts` (al_run_tests). A bundle can start and compile yet fail al_run_tests without node_modules.
  - Consumer today: trto-al `.mcp.json` runs `node ${AL_BRIDGE_HOME}/dist/index.js`. Parent #12: source-repo CI builds the single-file bundle; vendoring into al-mcps is the next ticket.
  - CI (`.github/workflows/test.yml`): Node 22, ubuntu + windows, unit + e2e (e2e downloads the pinned AL LS VSIX). `engines.node >=20`. Local node v24.
  - A local esbuild feasibility probe was blocked by the auto-mode classifier; not run.
- Q Proof scope → **All tools + run_tests** (judge ASK, pick A 0.8; owner confirmed). Spec adds: bundle registers every tool the unbundled server does; al_run_tests' connection modules load with no node_modules. AC3 stays.
- Judge: Platforms → CI proves the bundle ACs on Linux + Windows, Node 22 (CI's version); engines >=20 declared, not proven (DECIDE 0.87).
- Judge: AC4 (ticket's fallback doc) → ASK, pick drop 0.7; folded into the spec-go question: spec drops it, N2 = build stops and asks instead of falling back.
- Spec drafted (.dev/spec.md): M1-M5, N1-N2, AC1-AC6 (ticket AC2 → AC1, ticket AC3 → AC4).
- Ambiguity pass: actors n/a (dev/CI) · data scope n/a · boundaries: bundle copied alone, no node_modules on resolution path (AC1) · errors: run_tests unreachable host → connection error, not module error (AC3) · existing behaviour: unbundled server + suites preserved (N1/AC6) · upgrade/existing data n/a. No open questions.
- Spec go → **Go** (judge ASK, Go 0.8; owner approved 2026-11-29). AC4 fallback dropped.
- Verify: 1 violation (AC5 route not observable by test_cmd) → fixed mechanically: AC5 now reads the CI workflow definition. last_step verified → handoff.
