# Autonomy Loop, Slice 1 (Foundations) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Retire the kanban board, move every card to GitHub issues, and rewrite the rules so Claude and Codex agents both work from issues.

**Architecture:** Pure TypeScript tools under `tools/autonomy/`, tested with Vitest, that (a) parse the board from every branch into de-duplicated issue specs and (b) apply labels and issues through a small `GhClient` interface backed by the `gh` CLI. The doc sweep rewrites the constitution, `CLAUDE.md`, `AGENTS.md` and `README.md`. The board and the kanban skill are deleted only after the migration has run against the real repo.

**Tech Stack:** TypeScript (strict, `tsconfig.tools.json`), `tsx`, Vitest via `node tools/vitest.mjs`, `gh` CLI.

**Spec:** `docs/superpowers/specs/2026-12-05-autonomy-loop-design.md` (§2, §10, §11 slice 1, "Calls made after the builder check").

## Global Constraints

- Branch `autonomy-loop`, worktree `C:\Users\David\Robotech-autonomy`, based on `asset-pipeline`.
- Repo: `baldie/Robotech`, **public**.
- Label kinds are fixed: `task`, `system:<name>`, `decision`, `taste:<category>`, `blocking`, `bug`, `critical`, `high`, `medium`, `playtest`, `session`, `taste-ref`, `agent-proposed`, `in-progress`, `needs-attention`, `verdict-followup`, `decided-by-critic`, `release-blocked`, plus `decided:a`…`decided:e`.
- Taste categories are a fixed list: materials, silhouettes, ui, colour-lighting, audio, pacing.
- Column mapping: To Do → open `task`; In Progress → open `task` + `in-progress`; Needs David → open `decision`; Done → closed `task`.
- No agent ever acts with David's GitHub login; issue mechanics in `CLAUDE.md` say agents use `GH_TOKEN` set to an App token. (The App itself is created in this slice's David checklist; until it exists, migration runs once under David's `gh` login, by David's approval.)
- Historical plans, specs and `.superpowers/` ledgers are not rewritten.
- Markdown stays hand-wrapped prose; Prettier ignores `*.md`.
- `npm run ci` must pass at every commit.

## Review Focus

1. **The same card on several branches with different text.** Expect one issue, built from the copy on the most advanced branch in this order: `asset-pipeline`, `codex/flight-core`, `codex/music-vitest`, `main`. Pinned in Task 1.
2. **A card with no id comment.** Expect it to dedupe by exact title and still migrate. Pinned in Task 1.
3. **Re-running the migration after a partial failure.** Expect no duplicate issues; each issue carries a `kanban-id` marker that the run checks first. Pinned in Task 2.
4. **Mojibake already in the board** (`â€”` for `—`, from the cp1252 incident `kanban.py` records). Expect issue text repaired to proper UTF-8. Pinned in Task 1.
5. **Card bodies longer than GitHub's 65,536-character issue limit, or containing `<!-- -->`.** Expect truncation with a note, not a failed API call; comments kept as text. Pinned in Task 1.

---

### Task 1: Parse and merge boards into issue specs

**Files:**
- Create: `tools/autonomy/board.ts`
- Test: `tools/autonomy/board.test.ts`

**Interfaces:**
- Produces:
  - `type Column = 'Needs David' | 'To Do' | 'In Progress' | 'Done'`
  - `interface Card { id: string | null; title: string; body: string; column: Column }`
  - `parseBoard(markdown: string): Card[]`
  - `mergeBoards(boards: readonly Card[][]): Card[]` (boards ordered most advanced first; first occurrence wins; key = id, else title)
  - `interface IssueSpec { key: string; title: string; body: string; labels: string[]; closed: boolean }`
  - `toIssueSpec(card: Card): IssueSpec`
  - `repairMojibake(text: string): string`
  - `const MAX_BODY = 65_000`

- [ ] **Step 1: Write the failing tests** in `board.test.ts`:
  - `parseBoard` on a fixture with all four columns, one card without an id: returns 4 cards with the right `column`, `id: null` for the bare one, body trimmed, leading extension comment block ignored.
  - `mergeBoards([[a1], [a2, b]])` where `a1`, `a2` share an id: result is `[a1, b]`.
  - `mergeBoards` dedupes two id-less cards with the same title.
  - `toIssueSpec` mapping: To Do → `labels: ['task']`, `closed: false`; In Progress → `['task', 'in-progress']`; Needs David → `['decision']`; Done → `['task']`, `closed: true`.
  - `toIssueSpec(card).body` ends with `<!-- kanban-id: <key> -->` and contains the line `Migrated from Robotech.kanban.md (column: <column>).`
  - `repairMojibake('a â€” b')` → `'a — b'`; text without mojibake is returned unchanged.
  - A 70,000-character body is cut to at most `MAX_BODY` characters and ends with the marker and `(truncated in migration; full text in git history of Robotech.kanban.md)`.

- [ ] **Step 2: Run** `node tools/vitest.mjs run tools/autonomy/board.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `tools/autonomy/board.ts`.** Parse line by line using the regexes `kanban.py` uses (`^## (.*)$`, `^#### (.*)$`, `^<!--\s*id:\s*(\S+)\s*-->$`). `repairMojibake` re-decodes runs that are valid cp1252-encoded UTF-8 (encode the string as cp1252 bytes, decode as UTF-8, keep the result only if it decodes cleanly and is shorter).

- [ ] **Step 4: Run the tests.** Expected: PASS.

- [ ] **Step 5: Commit** `feat(autonomy): parse the board into issue specs`.

### Task 2: Labels, the gh client, and the migration command

**Files:**
- Create: `tools/autonomy/labels.ts`, `tools/autonomy/gh.ts`, `tools/autonomy/migrate-board.ts`
- Test: `tools/autonomy/labels.test.ts`, `tools/autonomy/migrate-board.test.ts`
- Modify: `package.json` (scripts `autonomy:labels`, `autonomy:migrate`)

**Interfaces:**
- Consumes: Task 1's `parseBoard`, `mergeBoards`, `toIssueSpec`, `IssueSpec`.
- Produces:
  - `interface LabelDef { name: string; color: string; description: string }`, `const LABELS: readonly LabelDef[]`, `const TASTE_CATEGORIES: readonly string[]`
  - `interface GhClient { listLabels(): Promise<string[]>; createLabel(l: LabelDef): Promise<void>; listIssueBodies(): Promise<{ number: number; body: string }[]>; createIssue(s: IssueSpec): Promise<number>; closeIssue(n: number): Promise<void> }`
  - `ghCli(repo: string): GhClient` (shells out to `gh`, all issue states, paginated)
  - `ensureLabels(gh: GhClient): Promise<string[]>` (returns names created)
  - `migrate(gh: GhClient, specs: IssueSpec[], opts: { apply: boolean }): Promise<{ created: number[]; skipped: string[] }>`
  - `BOARD_REFS = ['asset-pipeline', 'codex/flight-core', 'codex/music-vitest', 'origin/main']`

- [ ] **Step 1: Write the failing tests.**
  - `labels.test.ts`: names are unique; every color matches `/^[0-9a-f]{6}$/`; `LABELS` contains every name in Global Constraints, with `taste:<c>` for each of `TASTE_CATEGORIES`.
  - `migrate-board.test.ts`, using an in-memory fake `GhClient`:
    - `ensureLabels` creates only the missing labels.
    - `migrate(..., { apply: false })` calls neither `createIssue` nor `closeIssue`, and reports every key in `skipped: []`, `created: []` with a dry-run count.
    - `migrate(..., { apply: true })` creates one issue per spec and closes those with `closed: true`.
    - A second `apply` run against the same fake creates nothing and reports every key as skipped (marker found in existing bodies).

- [ ] **Step 2: Run** both test files. Expected: FAIL.

- [ ] **Step 3: Implement.** `migrate-board.ts` main: read each ref with `git show <ref>:Robotech.kanban.md` (skip refs that lack the file), merge, print a table of key / column / title, and with `--apply` call `ensureLabels` then `migrate`. Repo from `--repo`, default `baldie/Robotech`.

- [ ] **Step 4: Run the tests, then** `npx tsx tools/autonomy/migrate-board.ts` (dry run, no `gh` needed for parsing). Expected: PASS; dry run lists each card once, with total unique cards across the four refs.

- [ ] **Step 5: Commit** `feat(autonomy): labels and an idempotent board migration`.

### Task 3: The rules sweep

**Files:**
- Modify: `CONSTITUTION.md` (§2, §3, §6, §8), `CLAUDE.md`, `AGENTS.md`, `README.md`, `.gitattributes` (comment), `.prettierignore` (drop the board entry)

**Interfaces:**
- Consumes: label names from Task 2's `LABELS`.
- Produces: the issue mechanics later slices and every agent rely on: the claim comment format `<!-- claim: <claimant> run=<id> until=<ISO-8601> -->`, the decision-card answer rule, the `GH_TOKEN` rule.

- [ ] **Step 1: Constitution.** §2: replace the surfacing trigger with spec §1's rule and its "expensive to undo" list verbatim; surfacing is a `decision` issue (with `blocking` when expensive to undo) instead of a `Needs David` card. §3: settled calls live in closed `decision` issues; project-level ones also get a `Decisions/NNNN` entry. §6: add the `Taste.md` pointer, the fixed taste categories, and the critic exception from spec §7. §8: "Keep the board current" becomes "Keep the issues current", GitHub issues are the shared memory.
- [ ] **Step 2: `CLAUDE.md`.** Replace the board row and the board-mechanics paragraph with a "Work lives in GitHub issues" section: the label table, claim comment format and lease rule, how to file a decision card (lettered options, trade-off table, recommendation, answered by a lone letter), agents use `GH_TOKEN` and never David's login, and the runner port exception (5183 / 4183) as a note for slice 4.
- [ ] **Step 3: `AGENTS.md`, `README.md`, `.gitattributes`, `.prettierignore`.** Point `AGENTS.md` at `CLAUDE.md` "for how work is tracked in GitHub issues". Remove the board bullet from `README.md`. Reword the `.gitattributes` comment without the board. Delete the board block from `.prettierignore`.
- [ ] **Step 4: Verify** `npm run ci`. Expected: PASS.
- [ ] **Step 5: Commit** `docs: work lives in GitHub issues`.

### Task 4: David's setup checklist (blocking for Task 5)

These need David's own accounts. One batch, one look.

- [ ] **Step 1:** Install the GitHub CLI: `winget install --id GitHub.cli -e` (agent may run this).
- [ ] **Step 2 (David):** `gh auth login` in a terminal, choosing GitHub.com, HTTPS, browser login.
- [ ] **Step 3 (David):** Create the GitHub App from the manifest in `tools/autonomy/app-manifest.json` (agent writes it: name "Robotech Runner", permissions issues write, pull requests write, contents write, metadata read, **no** workflows; installed only on `baldie/Robotech`). Save the private key outside both repos.
- [ ] **Step 4 (agent, after Step 2):** Create the `main` ruleset with `gh api`: require a pull request, block force pushes and deletion, David on the bypass list. The required CI status is added in slice 4, when the runner first posts it.
- [ ] **Step 5 (agent):** Create a user Project "Robotech" with Todo / In Progress / Done and auto-add for this repo's issues.

### Task 5: Run the migration, delete the board, guard against remnants

**Files:**
- Delete: `Robotech.kanban.md`, `.claude/skills/kanban/`
- Create: `tools/autonomy/no-kanban.test.ts`
- Memory: `C:\Users\David\.claude\projects\c--Users-David-Robotech\memory\kanban-as-shared-memory.md` → replaced by `issues-as-shared-memory.md`; `MEMORY.md` line updated

- [ ] **Step 1:** `npx tsx tools/autonomy/migrate-board.ts --apply`. Expected: labels created, one issue per unique card, Done cards closed. Re-run: zero created.
- [ ] **Step 2: Write the guard test** `no-kanban.test.ts`: `git grep -il kanban` returns only paths under `docs/superpowers/plans/`, `docs/superpowers/specs/`, `Artifacts/`, `tools/autonomy/` (the migration tool names the old file) and `Decisions/`.
- [ ] **Step 3: Run it.** Expected: FAIL (board and skill still present).
- [ ] **Step 4:** Delete the board and the skill. Run the guard test and `npm run ci`. Expected: PASS.
- [ ] **Step 5:** Update agent memory as listed.
- [ ] **Step 6: Commit** `chore: retire the kanban board`. Then leave a short note on the open issue for each of `codex/flight-core` and `codex/music-vitest` that the board is gone and their next merge from `main` removes it, and that their cards now live as issues.
