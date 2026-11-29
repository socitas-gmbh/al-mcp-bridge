#!/usr/bin/env node
/**
 * Build the single-file server: dist/al-mcp-bridge.mjs.
 *
 * One ESM file that runs with plain `node`, with no node_modules next to it.
 * The AL language server is NOT bundled; it still comes from the installed AL
 * extension (AL_LS_PATH / autodetect).
 *
 * The build fails, and never falls back to a multi-file layout, when the
 * output would still need a package at runtime (see `guard` below).
 */
import { build } from "esbuild";
import { isBuiltin } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "dist", "al-mcp-bridge.mjs");

// Optional native accelerators that ws / node-fetch load inside try/catch and
// fall back from cleanly. The only runtime requires the bundle may keep.
const OPTIONAL_EXTERNALS = ["bufferutil", "utf-8-validate", "encoding"];

// ajv's standalone-code generator keeps these requires inside string and
// template literals (`uri.code = 'require("ajv/dist/runtime/uri").default'`).
// They are text for generated source and never run: the MCP SDK uses ajv's
// in-memory compile. Exact ids only; anything else still fails the build.
const AJV_CODEGEN_TEXT = new Set([
  "ajv/dist/runtime/validation_error",
  "ajv/dist/runtime/uri",
  "ajv/dist/runtime/ucs2length",
  "ajv/dist/runtime/equal",
  "ajv-formats/dist/formats",
]);

/**
 * @microsoft/signalr loads its Node stack through an indirect
 * `requireFunc("ws" | "eventsource" | ...)`, which a bundler cannot follow.
 * Left alone the bundle builds and then dies with MODULE_NOT_FOUND the first
 * time al_run_tests connects. Rewrite those calls to static requires.
 */
const signalrStaticRequire = {
  name: "signalr-static-require",
  setup(b) {
    b.onLoad(
      { filter: /@microsoft[\\/]signalr[\\/]dist[\\/](cjs|esm)[\\/](HttpConnection|FetchHttpClient)\.js$/ },
      (args) => {
        const src = readFileSync(args.path, "utf8");
        let n = 0;
        const contents = src.replace(/\brequireFunc\(/g, () => {
          n++;
          return "require(";
        });
        if (n === 0) {
          throw new Error(
            `signalr-static-require: no requireFunc( in ${args.path}; the signalr layout changed, review this plugin.`,
          );
        }
        return { contents, loader: "js" };
      },
    );
  },
};

mkdirSync(dirname(OUT), { recursive: true });

const result = await build({
  entryPoints: [resolve(ROOT, "src", "index.ts")],
  outfile: OUT,
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  metafile: true,
  logLevel: "warning",
  external: OPTIONAL_EXTERNALS,
  plugins: [signalrStaticRequire],
  banner: {
    // CJS dependencies (ws, node-fetch, ...) call require(); give them a real one.
    js:
      `import { createRequire as __alBridgeCreateRequire } from "node:module";\n` +
      `const require = __alBridgeCreateRequire(import.meta.url);`,
  },
});

// Guard (no silent fallback): the output must need nothing but Node builtins
// and the optional dependencies above.
// True when the match is the text of ajv's generated-source templates:
// `<x>.code = 'require(...)...'` or a codegen_1._`require(...)...` template.
function isCodegenText(code, index) {
  const lineStart = code.lastIndexOf("\n", index) + 1;
  return /(\.code = '|codegen_1\._\)`|\.formats = \(0, codegen_1\._\)`)$/.test(code.slice(lineStart, index));
}

function guard() {
  const outputs = Object.keys(result.metafile.outputs);
  if (outputs.length !== 1) {
    throw new Error(`expected one output file, got ${outputs.length}: ${outputs.join(", ")}`);
  }
  const code = readFileSync(OUT, "utf8");
  const problems = [];
  if (/\brequireFunc\(/.test(code)) problems.push("leftover requireFunc( call");
  for (const m of code.matchAll(/\b(?:__require|require)\(\s*(["'])([^"']+)\1\s*\)/g)) {
    const id = m[2];
    if (isBuiltin(id) || OPTIONAL_EXTERNALS.includes(id)) continue;
    if (AJV_CODEGEN_TEXT.has(id) && isCodegenText(code, m.index)) continue;
    problems.push(`runtime require of "${id}"`);
  }
  // A require whose argument is not a plain string literal cannot be checked
  // and fails at runtime ("Dynamic require ... is not supported").
  for (const m of code.matchAll(/\b(?:__require|require)\(\s*(?!["'][^"']*["']\s*\))([^)\n]{0,60})/g)) {
    const line = code.slice(code.lastIndexOf("\n", m.index) + 1, m.index);
    if (/(function|=>|=\s*\(?)\s*$/.test(line) && /^[a-z]\)?$/.test(m[1])) continue; // shim definition
    problems.push(`non-literal require(${m[1].trim()})`);
  }
  if (problems.length > 0) {
    throw new Error(
      `bundle is not self-contained: ${[...new Set(problems)].join("; ")}. ` +
        `Not falling back to a multi-file layout; decide how to handle the dependency.`,
    );
  }
}

try {
  guard();
} catch (err) {
  process.stderr.write(`[build-bundle] ${err.message}\n`);
  process.exit(1);
}
process.stdout.write(`[build-bundle] ${OUT}\n`);
