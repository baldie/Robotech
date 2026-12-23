# Crew tooling audit (#2307)

Written 2026-12-21 by a Tower cloud builder (run `cb-2307`). It recommends;
it installs, connects and configures nothing. Each item David answers yes
becomes its own small setup card.

## How it was done, and what was assumed

- **One auditor, not a swarm.** The card suggested six lane auditors and a
  merge pass. The Claude pool is on Keel's pacing plan this week (#2255), so
  one builder covered all six lanes and ranked them together. A swarm would
  mostly have re-read the same repo six times.
- **Inventory is the repo plus the cloud session.** David's PC (user-level
  `~/.claude/` settings, plugins, MCP servers, Tower's usage hook) is not
  visible from a cloud run. Where that matters the item says so.
- **David's comment shaped the ranking.** He asked for local scripts that
  replace rules agents must remember each run. Those rank first: they cost
  no tokens, need no account, and are agent-sized PRs.
- **Token cost** means context loaded per session (tool definitions, skill
  or rule text) plus per-call output. Figures are estimates; nothing here was
  measured.

## What exists today

| Kind | What | Lanes | Verdict |
|---|---|---|---|
| Agents | `.claude/agents/` keel, lark, mach | Keel, Lark, Mach | Keep |
| MCP | Roundtable - Crew (`roundtable_board`, `roundtable_ask`) | all | Keep |
| Skills | none in the repo | | see item 7 |
| Hooks, permissions | no `.claude/settings.json` in the repo | | see items 2–4 |
| Plugins | none in the repo | | see item 5 |
| Scripts | `gh:app`, `status`, `dispatch`, `flow:metrics`, `pr:refresh`, `shot`, `visual`, `perf`, `perf:city`, `budget`, `a11y`, `shadows`, `release:boot-check`, `audio:check`, `ai:bench`, `ci:fast` | all | Keep: these are the project's real tooling and most candidates below duplicate one |

Text loaded each run, in words: `CLAUDE.md` 1,991 (cap 2,000) and
`CONSTITUTION.md` 1,787 for everyone; builder brief 791; reviewer brief 1,430
plus `docs/review/orientation.md` 3,631; Lark 1,549, Mach 899, Keel 811. None
is waste on its own, but many lines are rules a script could enforce instead
(items 1–3), and `CLAUDE.md` has no room left for new ones.

## Ranked list for David

Answer yes or no per number.

| # | What | Helps | Tokens | Money | Where |
|---|---|---|---|---|---|
| 1 | `gh:app` enforces the comment rules: refuses a body whose first line is a lone capital letter, appends the cloud footer itself | every agent | saves (rule text can go) | free | both |
| 2 | Repo deny rules and one PreToolUse hook: no edits to `.github/workflows/`, no plain `gh`, no reading the app key | every agent | 0 until it fires | free | both |
| 3 | SessionStart hook: sets `ROBOTECH_BUILDER` and `GIT_LFS_SKIP_SMUDGE=1` from the session kind | builders, crew | saves (brief lines go) | free | both |
| 4 | Usage capture as a repo Stop hook: each session's tokens summed from its transcript into one line on `keel-data` | Keel, Tower | 0 | free | both |
| 5 | Run gates as scripts: `npm run gate -- mach`, `-- lark` answer "run or exit" in one call | Mach, Lark | saves a few k per skipped run | free | cloud |
| 6 | `typescript-lsp` plugin (Anthropic's official marketplace); **tried, no** (#2633) | builders, reviewers | small; saves grep reads | free | both, cloud needs setup |
| 7 | Move long procedures into project skills (`.claude/skills/`), loaded only when used | everyone | saves; frees `CLAUDE.md` room | free | both |
| 8 | Chrome DevTools MCP (Google), Mach only, through its CLI | Mach | high as MCP, ~0 as CLI | free | both |
| 9 | Built-in `/security-review` on PRs that touch `package.json` or secrets handling | Keel, reviewers | one run per such PR | free | both |
| 10 | `ccusage` on David's PC | David, Tower-local | 0 | free | PC only |

Not recommended (keep what we have): Playwright MCP, GitHub MCP, Context7 and
the community Babylon.js MCPs, Blender MCP, Vercel MCP, paid device farms.
Reasons are below.

## Detail per item

### 1. Comment rules in `gh:app` (high confidence)

- **What:** `tools/autonomy/app-token.ts` is the wrapper every agent already
  uses for GitHub. Today `status-cli.ts` and `refresh-pr.ts` add
  `CLOUD_FOOTER` themselves, but free-form comments through `gh:app` rely on
  each agent remembering two rules that appear in `CLAUDE.md`, the builder
  brief, the reviewer brief, Lark and the orientation. One mistake on the
  first rule reads as David's verdict on a decision card.
- **Change:** when the call writes a body (`issues/*/comments`, `pulls/*/reviews`,
  issue or PR create/edit), refuse a first line that is a lone capital letter,
  and append the right footer when `CLAUDE_CODE_REMOTE` is set and no agent
  marker is present (`hasAgentFooter` exists in `agent-comment.ts`). The rule
  text stays one line in `CLAUDE.md` as the why.
- **Setup:** one agent PR in `tools/autonomy/`, with tests. Keel's lane.
- **Risk:** low. It only rejects or appends; a bug shows as a refused post.

### 2. Repo deny rules and a guard hook (high confidence on rules, medium on hook detail)

- **What:** Claude Code reads `.claude/settings.json` in the repo, on David's
  PC and in cloud sessions. `permissions.deny` entries such as
  `Edit(.github/workflows/**)` and `Write(.github/workflows/**)` turn "never
  edit workflows" from a brief line into a hard stop. A small PreToolUse hook
  on Bash (a `tools/autonomy/guard.ts` script) refuses `gh …` without
  `gh:app`, `echo $ROBOTECH_APP_PEM`, reads of `~/.robotech-runner/`, and
  `--port` on `dev`/`preview`, each with a one-line message naming the right
  command.
- **Caveat:** a cloud session's own harness tells agents to use `gh api`; the
  hook message has to point them at `npm run gh:app --` instead, which is the
  repo's rule anyway.
- **Setup:** agent PR. Touches agent permissions, so it is card-only for Keel
  and Mach (their briefs); this card is the card. David's PC picks it up on
  the next session.
- **Risk:** a too-broad match blocks a legitimate command. Ship with tests
  over a list of real commands from recent runs.

### 3. SessionStart hook for the environment (medium confidence)

- **What:** a SessionStart hook can export variables for the rest of the
  session (`CLAUDE_ENV_FILE`). Set `ROBOTECH_BUILDER` from the session kind
  (`tower-cloud` when `CLAUDE_CODE_REMOTE` is set, else `tower-local`, unless
  already set) and `GIT_LFS_SKIP_SMUDGE=1`. The builder brief and the routine
  prompts then drop those lines.
- **Not** `npm ci` in the hook: it costs a minute on every session, including
  ones that never build.
- **Setup:** agent PR, together with item 2 (same file).
- **Unverified:** that every crew routine runs with the repo's project
  settings loaded. The cloud builder that wrote this did.

### 4. Usage capture as a repo hook (medium confidence)

- **What:** David's note says Tower captures token spend through a hook on
  his PC. Decision 0020 says Keel has no token visibility and uses runs and
  time as a proxy. A Stop (or SessionEnd) hook in the repo's settings would
  run for every crew session, cloud too: it sums the `usage` fields in the
  session transcript (`transcript_path` in the hook input), and appends one
  JSON line (run id, role, model, input, output, cache read and write) to a
  usage log on `keel-data` through `gh:app`.
- **Gain:** Keel's "worker-hours per shipment" gets a real token figure per
  shipment, which is what #2255's pacing needed.
- **Setup:** agent PR by Keel. First step: read Tower's existing hook on
  David's PC (not visible from here) and reuse its parsing.
- **Unverified:** how often a cloud session reaches a Stop event before the
  container is reclaimed; a run that dies early logs nothing.

### 5. Run gates as scripts (high confidence)

- **What:** Mach's Gate (fetch `mach-data`, read `lock.json` and
  `last-run.json`, push a lock, exit on a lost race) and Lark's "an idea under
  20 h old means exit" are deterministic, but each run spends a model turn
  reading the brief, fetching and deciding. `npm run gate -- mach` would print
  `run` or `exit: <why>` and take the lock in one call. Keel's hourly checks
  could follow.
- **Setup:** agent PR in `tools/autonomy/`. Mach and Lark briefs change one
  line each, which is their owners' call.

### 6. `typescript-lsp` plugin (medium confidence)

- **What:** Anthropic's official plugin marketplace (`claude-plugins-official`)
  ships a TypeScript language server plugin: go to definition, find
  references and diagnostics as tools. In a codebase this size, "who calls
  `stepRun`" by references is cheaper and more exact than grep plus reads,
  and it helps reviewers with orientation step 3 (read the callers).
- **Source:** [claude.com/plugins/typescript-lsp](https://claude.com/plugins/typescript-lsp).
- **Setup:** enable the plugin in `.claude/settings.json` (`enabledPlugins`),
  and the language server binary (`typescript-language-server`) has to be on
  PATH: a cloud environment setup script (David, in the environment settings)
  or a devDependency. The repo uses `typescript7`; check the server works
  with it before rollout.
- **Trust:** Anthropic publishes it. Local only, no network, no secrets.
- **Unverified:** the binary requirement comes from third-party guides; and
  the saving is a guess until a builder tries it on one ticket.

**Trial results (#2633, 2026-12-23): no, after two trials.** There is no third.

1. **The official plugin.** Its `typescript-language-server` drives `tsserver`,
   which TypeScript 7 no longer ships: 0 references to `stepRun`.
2. **Our own plugin** (a manifest plus an `.lsp.json` running
   `node node_modules/typescript7/bin/tsc --lsp -stdio` for `.ts`), tried in
   fresh `claude -p` sessions on Claude Code 2.1.357 in a cloud container.

- **Cloud sessions never start it.** Passed with `--plugin-dir`, the plugin
  loaded but the session had no LSP tool; the debug log says `Hosted session
  with no workspace trust […]: no plugin language server starts`. Placed in
  `.claude/skills/`, where a repo plugin has to live, it was not in the
  session's plugin list at all. The
  [docs](https://code.claude.com/docs/en/plugins/code-intelligence) say the
  same of all cloud sessions. This is Claude Code's own trust gate, so it was
  not worked around. Both sessions otherwise ran normally.
- **So the ticket's test could not be run:** no lookup, definition or
  diagnostic went through Claude Code's LSP tool, and there is no token
  comparison.
- **The server itself is fine**, driven directly by a script (not through
  Claude Code): ready in 41 ms, first `stepRun` references in about 2.3 s
  (486 in 99 files), repeats in 38 ms, definition and a deliberate type error
  both right, about 780 MB of memory. With no `node_modules` it exits at once
  with `Cannot find module`.
- **Grep is the bar to beat.** `grep -w stepRun` over `src` and `tools` took
  under 0.1 s and printed 556 lines (51 kB); leaving out tests and matching
  `stepRun(` cuts that to 21 lines (under 2 kB).
- **Not tested:** Windows, local builders (headless or not), and how a session
  copes when the server fails to start. The docs say a repo plugin loads
  locally only once the folder is trusted, and that `-p` alone is not enough.
- **Verdict: no.** Cloud builders and reviewers could not use it, at most 2
  of 6 builder slots are local (`tower.md`), and its worth there is unproven.
  No plugin and no brief change. If Claude Code ever starts plugin language
  servers in cloud sessions, trying again is a new decision for David.

### 7. Project skills for long procedures (medium confidence)

- **What:** a skill's description loads every session but its body loads
  only when used. Candidates: the shot rule and `npm run shot` usage, the
  status verbs, decision-card mechanics, the review procedure. `CLAUDE.md` is
  at 1,991 of its 2,000 words, so this is also where new rules could go.
- **Overlap:** the folder `CLAUDE.md` files already load on demand by
  directory. A skill only wins for procedures that cut across folders.
- **Setup:** agent PR; `tools/claude-md.test.ts` keeps guarding the root file.

### 8. Chrome DevTools MCP for Mach (medium-low confidence)

- **What:** Google's Chrome DevTools team publishes an MCP server
  ([chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp))
  that records a performance trace and hands back a summary, and emulates CPU
  throttling and viewports. That could show Mach where a phone-class frame
  goes without parsing trace JSON by hand.
- **Overlap:** `npm run perf`, `perf:city`, `budget` already measure frames
  headless. Test first whether the trace summary adds anything for a WebGL
  game, where most time is GPU and the summaries are page-load oriented.
- **Cost:** as an MCP server its tool definitions load into every session
  that enables it, so never enable it repo-wide. Its package also has a CLI;
  Mach can call that from Bash on demand at no standing cost.
- **Trust:** Google, open source, frequent releases. Runs a local Chrome.
- **Real phones:** not covered; nothing free here drives David's phone.

**Trial result (#2630, 2026-12-23): no.** Chrome DevTools CLI
(`chrome-devtools-mcp` 1.17.0, `chrome-devtools` binary, driven from Bash with
`start --headless --isolated`, `new_page`, `performance_start_trace`,
`performance_stop_trace`) was run against `dist/` on the street pose
(`?biome=city&cityseed=5&intro=0&perf=on&at=street`), with a 6 s trace.

- **It works as a CLI.** No MCP server was enabled. It needs the container's
  Chromium passed with `-e` and the software-WebGL args through `--chromeArg`.
- **The summary adds nothing for a frame.** It returned three page-load
  insights (CLS 0.00, Cache 4.1 kB, ModernHTTP) and no frame time, no
  long-frame list, no GPU figure. `perf:city` on the same pose returned frame
  and p95 time, the game's step and render CPU split, draws, triangles and
  render targets per pass.
- **The raw trace holds the GPU data the summary drops.** It had 137
  `GPUTask` events (about 10.6 s of GPU work in the 6 s window on software
  GL) and 371 `BeginFrame`, but reading them means parsing trace JSON by
  hand, which is what the item hoped to avoid.
- **Not compared on a GPU.** This cloud box has no GPU: `perf:city` read about
  1.2 s a frame, so its milliseconds are not David's. The finding is about what
  the summary reports, which does not depend on the machine.
- **Verdict: no.** Mach keeps `perf:city`, `perf` and `budget`. No brief change.

### 9. `/security-review` (medium confidence)

- **What:** a built-in Claude Code command that reviews pending changes for
  security issues. Constitution §7 makes dependency and secret hygiene the
  agents' channel. Keel could run it on PRs that touch `package.json`, the
  relay, or `tools/autonomy/app-token.ts`.
- **Setup:** none; a line in the reviewer brief. Cost: one extra pass on few PRs.

### 10. `ccusage` on David's PC (high confidence on the tool, low on the need)

- **What:** an MIT open-source CLI ([ccusage](https://www.npmjs.com/package/ccusage))
  that reads Claude Code's local session logs and reports daily, monthly and
  per-session tokens. It sees only sessions on that machine, so cloud
  routines are invisible to it. Item 4 covers both; this is the zero-effort
  fallback for David's own look.
- **Setup:** `npx ccusage daily` by David, by hand. Nothing to install in the repo.

## Not recommended

| Candidate | Why not |
|---|---|
| Playwright MCP | `npm run shot` and `visual` already drive the real build on the fake clock; the MCP's page snapshots are large and it has no gameplay moments |
| GitHub MCP | Duplicates `gh:app` and would act with whatever identity it is given, not the Robotech Runner app |
| Context7, community Babylon.js docs MCPs | The Babylon typings in `node_modules` are the exact version we ship and are free to read; the MCPs are third-party services or need a local index |
| Babylon scene MCPs (forum projects) | Community, early; agents do not edit scenes live |
| Blender MCP | Runs arbitrary Python in Blender on David's PC; the asset pipeline is scripted with gltf-transform |
| Vercel MCP | Hosting is card-only; the release gate scripts already read Vercel |
| Paid device farms, hosted profilers | Cost money (§2) |

## Wired in and not earning its place

Nothing found that should go. Two watch items:

- Every hourly crew run reads the whole Roundtable board. If Keel's usage
  numbers (item 4) show it as a large share, a Roundtable feature request for
  an "unread since" view is the fix, not a local script.
- The reviewer reads about 5,000 words of brief and orientation per review.
  It earns its place (the bug classes recur), but it is the largest fixed
  cost per PR.

Sources: [typescript-lsp](https://claude.com/plugins/typescript-lsp),
[chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp),
[ccusage](https://www.npmjs.com/package/ccusage),
[MCP for Babylon](https://forum.babylonjs.com/t/mcp-for-babylon-let-ai-agents-control-your-scene/62756).
