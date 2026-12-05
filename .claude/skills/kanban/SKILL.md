---
name: kanban
description: Use when work on this project starts, finishes, or is discovered, and the Robotech board needs to reflect it - or when asked to add, move, rename, remove, or show a card, task, or to-do. Keywords - kanban, board, Robotech.kanban.md, To Do, In Progress, Done, card, task, backlog, MD Kanban.
---

# Kanban

## Overview

`Robotech.kanban.md` at the repo root is the project's work tracker. It is owned by
the VS Code **MD Kanban** extension (`jeddak.md-kanban`), which requires an exact
shape: `##` column headings, `#### Title` cards, each followed by an
`<!-- id: task-<epochms>-<n> -->` comment.

**Always edit it with `kanban.py`. Never hand-edit it with Edit/Write.**

The ids are the reason. They must be unique, and the failure is silent — a
hand-written id that reuses another card's timestamp (`task-1796430131587-2`
beside an existing `task-1796430131587-1`) looks fine in review and collides
the moment anything else generates one the same way. The script reads real
wall-clock ms and checks for collisions. Hand-editing also flips the file to
CRLF, which turns every later diff into a whole-file rewrite.

## Quick Reference

Run from the repo root; the board path is found automatically. To target a board
elsewhere, `--file <path>` works either before or after the subcommand.

| Goal | Command |
|---|---|
| See the board | `python .claude/skills/kanban/kanban.py list` |
| Add to To Do | `... kanban.py add "Choose game platform & tech"` |
| Add to a column | `... kanban.py add "Fix save bug" --to "In Progress"` |
| Start work | `... kanban.py move "Choose game" --to "In Progress"` |
| Finish work | `... kanban.py move "Choose game" --to Done` |
| Retitle | `... kanban.py rename "Choose game" "Pick engine"` |
| Delete | `... kanban.py remove "Choose game"` |

Cards are matched by id, exact title, or unique substring — so `move "constitution"`
works. Ambiguous or missing matches are refused rather than guessed at, and the
script sentence-cases titles to match the board's convention.

## When to Update the Board

This is the part worth judgment:

- **Starting a tracked task** → move it to `In Progress` before beginning, not after.
- **Finishing one** → move it to `Done` in the same change that completes the work,
  so the board and the commit agree.
- **Discovering work mid-task** → `add` it to `To Do` rather than silently expanding
  scope. Mention it; don't just do it.
- **Not every change needs a card.** A card tracks work the user would want to see
  on a board, not every edit.

Report board changes in one line (`moved "Create repo" to Done`). Don't paste the
whole board back unless asked.

## Common Mistakes

| Mistake | Consequence |
|---|---|
| Hand-editing with Edit/Write | Invented ids collide; CRLF churn |
| Deriving an id from an existing card's timestamp | Two agents pick the same suffix |
| Moving a card to `Done` before the work is verified | Board lies about project state |
| Adding a card that duplicates an existing title | Refused by the script — run `list` first |

## Tests

`python .claude/skills/kanban/test_kanban.py` — 17 tests covering id uniqueness,
byte-identical round-trips, preamble and column-order preservation, CRLF handling,
and the refusal paths. Run them after changing `kanban.py`.
