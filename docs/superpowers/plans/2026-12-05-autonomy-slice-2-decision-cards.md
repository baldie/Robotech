# Autonomy Loop, Slice 2 (Decision Cards) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** David answers a decision card on his phone with one letter; an Action locks it; one nudge reaches him when cards pile up.

**Architecture:** Pure TypeScript modules in `tools/autonomy/` using only erasable syntax and `node:` built-ins, so GitHub Actions runs them with plain Node 24 (type stripping) and no `npm ci`. Two workflows call them: `decision-verdict.yml` on `issue_comment`, `nudge.yml` daily. Both use the workflow's own `GITHUB_TOKEN`; no model, no secrets.

**Spec:** `docs/superpowers/specs/2026-12-05-autonomy-loop-design.md` §3, §5 (kill switch), §11 slice 2.

## Global Constraints

- David's numeric GitHub user id: **3288637**. Only his comments lock.
- Grammar: first line is a lone letter, optional trailing punctuation: `^\s*([A-Za-z])\s*[.:)\-–—]?\s*$`. Rest is the note.
- A card declares its options in its body: `<!-- options: A=<title> | B=<title> -->`. No marker → the Action replies that the card is not in the decision format and locks nothing.
- Confirmation records the chosen option's title and the first 12 hex chars of the SHA-256 of the card body.
- Nudge: when ≥5 `decision` issues are open, or any is ≥7 days old, or any open one is `blocking`; at most once per 24 hours; posted as one comment @mentioning `baldie` on the issue labelled `autonomy-control`.
- Ruling: one pinned `autonomy-control` issue carries both the nudge and `pause`/`resume` (spec named two pinned issues; one is less on a phone).

## Review Focus

1. "Actually neither", "Both look off", "b?" → no lock, a reply listing valid letters. (Task 1 tests.)
2. A letter that is not one of the card's options (`C` on an A/B card) → no lock. (Task 1.)
3. Someone other than David comments a letter → workflow `if:` skips; script also rejects by id. (Task 1.)
4. David changes his mind on a closed card → relabel, latest wins. (Task 3 workflow: removes other `decided:*`.)
5. Workflow injection: comment text reaches the script only through `env`, never `${{ }}` inside `run:`. (Task 3 review.)

---

### Task 1: Verdict parsing (`tools/autonomy/verdict.ts`)

- Produces: `parseOptions(cardBody: string): { letter: string; title: string }[] | null`, `parseVerdict(comment: string, options: { letter: string; title: string }[]): { ok: true; letter: string; title: string; note: string } | { ok: false; reason: string }`, `bodyHash(body: string): string`, `DAVID_ID = 3288637`, CLI writing `result`, `letter`, `title`, `note`, `hash`, `reason` to `$GITHUB_OUTPUT`.
- [ ] Failing tests for every Review Focus 1–3 case, valid `A`, `a.`, `B —`, `A\nnote text`, marker parsing, hash length 12.
- [ ] Implement; tests pass; commit.

### Task 2: Nudge decision (`tools/autonomy/nudge.ts`)

- Produces: `decideNudge(input: { decisions: { number: number; createdAt: string; blocking: boolean }[]; now: string; lastNudgeAt: string | null }): { send: boolean; message: string }`; CLI that reads issues with `gh` and posts.
- [ ] Failing tests: 4 fresh → no; 5 → yes; one 8 days old → yes; one blocking → yes; nudged 3 hours ago → no; message lists issue numbers oldest first.
- [ ] Implement; pass; commit.

### Task 3: Workflows, control issue, card docs

- Create `.github/workflows/decision-verdict.yml`, `.github/workflows/nudge.yml`; add `autonomy-control` to `labels.ts`; document the options marker in `CLAUDE.md`; create and pin the control issue as the app.
- [ ] `npm run ci` passes; commit; merge to `main` (David's push: the app has no workflows permission by design).
- [ ] Live test: a throwaway decision card answered "Actually neither" (no lock), then `A` (locks).
