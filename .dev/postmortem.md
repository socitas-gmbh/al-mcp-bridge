# Postmortem — claude-al-development#14 (al-mcp-bridge PR 1)

## Spec gaps found in build
- Spec left the dummy-vs-real LS question open; a `node` stand-in LS works for AC1-AC3, real LS only for AC4.
- AC4's first draft required cop codes (AA0137 …) that depend on the AL install; this VM's AL_LS_PATH points at 18.1 with other cops. Fixed to the compiler error AL0305 plus a stability check.
- Local e2e needs `AL_LS_PATH` etc. unset and the pinned LS installed; with the VM env 8 existing analyzer tests fail (environment, not this change).

## Notifications / questions
- None sent; none needed.
- state_active_move on the issue failed (error-label-create: issue lives in another repo); gh-review-move skipped. Labels on the ticket repo were not moved.

## What caught something
- Plan agent: found signalr's indirect `requireFunc` before any build (the AC3 trap). Mutant build without the plugin proved AC3 bites.
- code-review (high): six nits, all fixed except the redundant CI step (kept: AC5 needs an explicit build step).
- security-review: nothing. Secret hook flagged a literal test password; replaced by a random one.
- Known guard limit: a require through an aliased `createRequire` result is not caught; only `require`/`__require` calls are.

## Deviations
- Code and test lanes were done in one session (small change), not two isolated agents.

## Rule proposals
- flow: build-session notes should say when the VM's AL_* env overrides the repo's pinned LS (cost ~20 min here).
- flow: gh-review-move/gh-active-move should handle code repo != issue repo.

## Flow-invariant audit
- Used: hard floor, never weaken tests, evidence before claims. In the way: none. Bought nothing: the per-increment lane split.
