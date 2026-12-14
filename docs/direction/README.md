# Direction ledger

Shared memory for **David, Muse, Tower and Lark**: where the game is heading and
what the creative director has proposed. The repo is public, so Muse can read it.

**Worker sub-agents do not need this folder.** Take your issue, ignore the ledger.

GitHub issues remain the only work queue. This ledger is direction, not tasks.

| File | What it holds | Who writes it |
|---|---|---|
| `ledger.md` | Priorities, system sequence, work in flight, cards waiting on David, retro outcomes | Tower (David and Muse may edit) |
| `ideas.md` | Lark's ideas, one row each, with status and the hit rate | Lark adds rows; Tower updates status as David reacts |
| `research.md` | Lark's research notes, so each run builds on the last | Lark |
| `lark-ledger.md` | Snapshot of Lark's discarded ideas (the live list sits in Scout's notes) | Scout, on David's request |

Roles: **Tower** coordinates agents, merges and builds Lark's top ideas behind
Options toggles. **Lark** (`.claude/agents/lark.md`) is the creative director and
files `idea` issues. Edit in small PRs; keep entries short.
