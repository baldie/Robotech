# tools/ci

Rules for what CI re-checks and keeping the edit loop fast, moved here from the root `CLAUDE.md` (#1422). The root
file and `CONSTITUTION.md` still apply.

**What a PR re-checks** (#287, #1118). `tools/ci/scope.ts` reads the PR's
diff. The asset tier (`*.bake.test.ts`, `assets`, `assets:verify`) runs only
when the pipeline, `assets/`, `public/assets/`, `public/decoders/`, the deps, or
a file they import changed. The visual shots run only when something the built
game or its harness is made of changed (`src/` but its tests, `public/`,
`index.html`, the build config, the deps, `tools/visual`, `tools/release`, a
`tools/` file the game imports), and never for a **pixel-inert** file: the shots
are silent, so sound (`src/core/audio`, `assets/audio`, `public/audio`,
`tools/audio`, `tools/release/audio-*`), prose, `CREDITS.md`, `tools/autonomy`
and tests cannot move a pixel. An audio module that drawing code reads a value
from (the car alarm times the hazard lamps, the mute prefs label the menu) is
not inert; scope.ts finds those from the imports, outside the sound wiring
(`src/main.ts`, `src/ui/*Audio.ts`). The sweeps run only the files whose import
closure holds a changed file (all of them for the deps, the compiler or the
Vitest config). A docs-only PR (`*.md` outside `src/`, `public/`, `assets/`,
plus `docs/` and `Decisions/`; not `CREDITS.md`) runs format and lint only. A
push to `main`, or a change to `ci.yml` or `tools/ci/`, runs everything, every
sweep included. A skipped tier skips its steps, never its job, so `ci` and
`visual` always report; never give `ci.yml` a `paths:` filter. A test that bakes
real models is named `*.bake.test.ts`, so the edit loop leaves it out.

**Keep the edit loop fast** (#472). No ci:fast test file should take more than
a few seconds. When a check must cover a whole city, every seed or every
building, test a small, seeded, representative sample in the `*.test.ts` and
put the exhaustive case in a `*.sweep.test.ts` beside it (share the checks, as
`src/core/city/interior.checks.ts` does). ci:fast leaves sweeps out; `npm test` and
`npm run ci` run them all, CI's `ci sweep` shards run the ones a PR reaches, and every
push to `main` runs them all (#1118).

Vitest's summary line counts a test file's own top-level code, including
`describe` bodies, as `import`, so a high `import` figure usually means a file
builds cities at load, not that Babylon is slow (#506). To see which files,
add `--experimental.importDurations.print`. Transformed modules are cached on
disk between runs (`experimental.fsModuleCache`, in
`node_modules/.experimental-vitest-cache`). The cache is keyed by file
content; if it ever seems stale, run `npx vitest --clearCache`.
