# Plan (architect, abridged)
- esbuild devDep; scripts/build-bundle.mjs -> dist/al-mcp-bridge.mjs (ESM, createRequire banner).
- signalr loads ws/eventsource/etc via indirect requireFunc: plugin rewrites to static require; fail if no rewrite.
- external bufferutil/utf-8-validate/encoding (try/catch optional). Post-build guard: any non-builtin runtime require => build fails (N2).
- npm run build = tsc && bundle; bin/main/start stay dist/index.js.
- Tests: tests/unit/bundle.test.mjs (AC1-3, dummy LS), tests/e2e/bundle.parity.test.mjs (AC4), tests/unit/ci-workflow.test.mjs (AC5); helper bridge.mjs gets entry/lsPath/copyBundleAlone.
- CI: step "Build single-file bundle" after Build.
- AC6: mutation evidence.
