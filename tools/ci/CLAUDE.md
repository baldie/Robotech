# tools/ci

What CI re-checks and keeping the edit loop fast. The root `CLAUDE.md` and
`CONSTITUTION.md` still apply.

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
plus `docs/` and `Decisions/`; not `CREDITS.md`) runs format and lint only, and `lint` ends with the prose tests (#2803, list in `tools/ci/prose-tests.mjs`: the retired-board, `CLAUDE.md`, planning and reference-picture tests), so a retired board term or an over-cap `CLAUDE.md` fails the PR. A new test that reads docs joins that list. A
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
push to `main` runs them all (#1118). The shards share the work by the costs in
`tools/ci/sweep-shards.ts` (#2752): add a new sweep of 15 s or more there.

**`ci:fast --shard <n>/<count>`** (#3680) runs one slice of the quick tests. CI splits them
over two machines, jobs `ci fast 1/2` and `ci fast 2/2` (#3681). The typechecks, prettier, eslint and the TDD gate run on shard 1 only; a bad
value exits 2. Plain `ci:fast` is unchanged. The slices are dealt by `QUICK_SECONDS` in
`sweep-shards.ts` (files of 4 s or more; the rest count 1 s), and shard 1 starts
`FIRST_SHARD_EXTRA_SECONDS` loaded for its extra checks. Re-measure when the halves drift apart.

**`ci:fast --changed`** (#4310) is what builders run as they edit and before they push: the same
checks, but of the quick tests only those whose imports reach a file changed since `origin/main`
(uncommitted and untracked files count), plus every one that reads the disk, which no import shows.
It finds those on each run by searching the quick test files for `readFile`, `readdir` (`Sync` or not),
`globSync` and `ls-files`, so there is no list to keep. A test that reads the disk through a helper
is missed; the PR's `ci` still runs every test. If `origin/main` cannot be compared it runs every
quick test and says so. It exits 2 beside `--shard` or `--no-tests`.

**`ci:fast --no-tests`** (#3805) runs the typechecks, prettier and eslint only, and exits 2 beside
`--shard`. The merge sweep's refresh uses it, as its push starts the CI that runs the tests.
Builders run `ci:fast -- --changed`.

**The TDD gate** (#1557, `tools/ci/tdd-gate.ts`, multiplayer spec §11 rule 5).
A PR changing multiplayer code (`src/core/net/`, `src/server/`, any
`multiplayer` path) needs a test-only commit (typed stubs allowed) before any
code commit. Inside `ci:fast` on a PR in CI only (the event file gives the
range and body), it fetches the event's base if the checkout lacks it (else
uses the merge ref's main parent, #1567), deepens the shallow checkout to the
merge base, runs the
PR's changed test files in temporary worktrees at the merge base, the test
commit and the head, and requires every case the PR adds to fail there on an
assertion and pass at the head. A later case needs `Late test: <name>: <reason>`
in the body; a PR adding no behaviour says `No new behaviour: <reason>` and
carries a commit with `Mutation: <what>` and `Pinned: <test file>` (one line of
one file) that turns the pinned test red, then one putting it back. Locally:
`npm run ci:fast -- --tdd --body-file <f>` or `npm run tdd:gate`. CI reads the
body when the run starts, so after editing it, push or re-run.

Vitest's summary line counts a test file's own top-level code, including
`describe` bodies, as `import`, so a high `import` figure usually means a file
builds cities at load (#506). To see which files,
add `--experimental.importDurations.print`. Transformed modules are cached on
disk between runs (`fsModuleCache`, in `node_modules/.vitest-cache`). The
cache is keyed by file content; if it ever seems stale, run `npx vitest --clearCache`.

**A merge batch is gated member by member** (#1776, #1912). This holds only for a
batch the app opened (a `batch/*` ref in this repo with the batch state, `isBatchHead`);
a batch tag in any other PR gets the ordinary gate. The sweep copies each
member's `No new behaviour:` and `Late test:` lines into the batch body
(`- #<n> tdd: …`), and the gate runs once per member over base..that member's
head with only its own lines, as on its own PR (`runBatchGate`). A batch commit
no member brought, or a gated file only a merge commit changes, is refused.

**Two TypeScripts** (#1537). `typescript7` (`npm:typescript@7`, the native
compiler) does the typechecking: `build`, `check` and ci:fast call
`node_modules/typescript7/bin/tsc` by path. `typescript` is Microsoft's
side-by-side `@typescript/typescript6`, because typescript-eslint (and the
editor's language service) still need the TS 6 JS API, which TS 7 does not ship.
Both install a `tsc` bin, so a bare `npx tsc` may run TS 6. When
typescript-eslint supports TS 7 (its issue #10940), drop the alias.
