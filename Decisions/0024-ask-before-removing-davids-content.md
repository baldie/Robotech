# 0024 — Nothing David put in the game comes out without his explicit yes

**Status:** decided · **Date:** 2026-12-27 · **Decided by:** David, in chat with
Scout · **Recorded:** 2026-12-28
([#3455](https://github.com/baldie/Robotech/issues/3455))

## Decision

David's words: "From now on make sure you get my explicit approval before pulling
content that I put in."

The working rule is one section of `CLAUDE.md`, "Ask before removing what David
put in". Its detail (what is covered, what counts as his yes, what to do without
one) is Scout's reading, not David's words. Other files only point to it.

## Why

[#2161](https://github.com/baldie/Robotech/issues/2161) asked for the rename to
Robocross, the fan notice and a way to pause the site. One line in it also removed
two songs David had put in, and nothing on it quotes him agreeing to that.
[#2292](https://github.com/baldie/Robotech/pull/2292) built it as written. David
found out on 2026-12-27, when he asked what had happened to the music.

The constitution (§2) already calls deleting something of his expensive to undo.
What was missing is what a ticket must show before a builder may do it.

## Worked cases (from Scout's ticket, not David's words)

| Case | What happens |
|---|---|
| #2161 again | The rename, the notice and the pause get built. Both songs stay in, and a `blocking` card names them. |
| David sends a new version of one of his own sounds | It goes straight in, with no question. |
| David picks "remove it" on a card that names the thing | It comes out, and the ticket quotes him. |
| A ticket says "David wants this gone", with no quote | It stays in until he is asked. |
| A builder wants to drop one of his models to save memory | It stays in until he is asked. |

## What it does not change

- `CONSTITUTION.md` is untouched: its §2 already points this way.
- Removals made before this rule are not reopened by it.
