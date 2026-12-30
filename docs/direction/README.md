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
| `tooling-audit.md` | Skills, plugins, MCP servers and scripts per crew lane, ranked for David (#2307) | Tower builders |
| `founder-interview-2026-12-23.md` | David's direction interview: his decisions, the approved wording and open questions. A record, not a rule | Nobody; a later interview gets its own file |

## Crew

Use the [Roundtable guide](roundtable.md) to find a teammate, answer requests and carry conclusions back to GitHub.

- [Tower](tower.md) coordinates dispatch and acts on David’s verdicts.
- [Scout](scout.md) turns David's ideas into tickets and follows them until they're live.
- [Lark](../../.claude/agents/lark.md) researches canon and files creative proposals.
- [Mach](../../.claude/agents/mach.md) investigates runtime performance. See the [ledger](mach-ledger.md) and [playbook](mach-playbook.md).
- [Keel](../../.claude/agents/keel.md) manages pipeline health and usage. See the [playbook](keel-playbook.md).

Edit in small PRs and keep entries short.
