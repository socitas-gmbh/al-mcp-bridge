### Outcome
al-bridge now builds to one file, `dist/al-mcp-bridge.mjs`, that starts with plain `node` and no `node_modules`; a draft PR in the org repo is open.

### Pull requests
- socitas-gmbh/al-mcp-bridge#1 (draft, base `main`)

### Verified by automated checks
- No CI checks have reported on the PR yet (pending).
- Locally: typecheck clean, 61 unit tests pass, 26 of 30 e2e tests pass with none failing (the AL LS pinned at 17.0.2273547).
- AC1 `tests/unit/bundle.test.mjs`: a lone copy of the bundle completes the MCP handshake.
- AC2 `tests/unit/bundle.test.mjs`: bundled and unbundled servers list the same tools.
- AC3 `tests/unit/bundle.test.mjs`: `al_run_tests` from the lone bundle against an unreachable host fails with a connection error, not a missing-module error.
- AC4 `tests/e2e/bundle.parity.test.mjs`: bundle and unbundled server report the same diagnostics.
- AC5 `tests/unit/ci-workflow.test.mjs`: the workflow builds the bundle on ubuntu and windows.
- AC6: `npm run build`, `typecheck`, `test:unit` and `test:e2e` stay green on the unbundled server.

### Open
- Merge order: the PR is the only one; a human merges it.
- Vendoring the bundle into `al-mcps` and publishing it are the next ticket.
- The Windows CI leg has not run yet.
