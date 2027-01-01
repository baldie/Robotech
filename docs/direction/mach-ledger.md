# Mach ledger

Mach’s working memory lives on the **`mach-data`** branch, which Mach pushes to directly each run, as Keel does with `keel-data`. It is an orphan branch holding only these files; nothing on it ever merges to `main`. Tower creates it, empty, when it installs Mach’s schedule. History is append-only: never rewrite or delete an entry.

## Layout

| File | What it holds |
| --- | --- |
| `roundtable.json` | [Roundtable](roundtable.md) local state the board does not store (`pending`, waiting threads, notes for the next pass — not the board position `latest`), independent of the performance run lock. Unchanged on quiet checks. |
| `lock.json` | The live run: `{ "run": "mach-<utc stamp>", "started": "<ISO time>" }`. Pushed first; a lost push race means another run owns this slot. Cleared at the end. |
| `last-run.json` | The last finished run: id, start and end time, commit measured, outcome in one line. |
| `reference.json` | The known-good reference per scenario and device: commit, date and numbers. Moved only by a recorded experiment or a stated reason. |
| `snapshots.jsonl` | One JSON line per measurement (fields below). |
| `experiments.md` | The tried-and-settled index at the top, then one entry per experiment, newest last. |

## Snapshot line

```json
{
  "v": 1,
  "run": "mach-20261218T0300Z",
  "at": "2026-12-18T03:12:00Z",
  "commit": "<sha>",
  "device": "cloud-swiftshader | cloud-phone-emulated | david-pc | david-phone",
  "browser": "<name and version>",
  "profile": "<resolution, DPR, build flags>",
  "tool": "perf | perf:city | budget | capture | timings",
  "scenario": "<route id or pose, seed, ghosts>",
  "reps": 3,
  "intervalMs": { "p50": 0, "p95": 0, "p99": 0 },
  "workMs": { "cpuP95": 0, "gpuP95": "unknown" },
  "missedFrames": 0,
  "worstHitchesMs": [0],
  "longestSlowRun": 0,
  "counts": { "drawCalls": 0, "activeMeshes": 0 },
  "load": { "firstFrameMs": 0, "flyableMs": 0 },
  "memoryMB": "unknown",
  "spread": "<min–max of the reps for each headline number>",
  "notes": ""
}
```

Write `"unknown"` for any measurement the device or tool cannot give. Never fill a gap with an estimate.

The on-device frame capture (`tool: "capture"`, #1993, playbook §5) gives this line ready to paste, with `device: "on-device"` (set it to `david-phone` or `david-pc` when recording) and a few extra fields: `frames`, `seconds`, `framesOver16Ms`, `hitches` (each worst hitch's ms, run clock, the core events of the frame it followed, and `stepMs` and `renderMs`, the CPU time of that frame's loop outside `scene.render` (steps, view and HUD) and of its `scene.render`: one large says which half was slow, neither says the time went elsewhere; states such as `noticed` are not events), `workMs.stepP95` and `renderP95`, `jsHeapMB` (Chrome's JS heap only, not `memoryMB`), `renderer` and `gaps` (pauses and hidden-tab returns dropped).

## Experiment entry

Copy this block into `experiments.md` for every experiment, including ones rejected before code was written.

```markdown
### E<n> — <short title>

- **Status:** open | kept | rejected | no-change
- **Commit:** <sha measured> · **PR:** #<n> or none
- **Device / profile:** <device, browser, resolution>
- **Scenario:** <tool, route or pose, seed, ghosts, load>
- **Prior attempts:** <E-numbers and links, or “never tried”>
- **Hypothesis:** <cause> → <change> should move <metric> by <amount>
- **Rejection criterion:** <what result rejects it>
- **Before / after:** table of p50, p95, p99, missed frames, worst hitch, counts, with spread
- **Wider suite:** <other scenarios re-run and their result>
- **Visual evidence:** <`perf:same` result, shot or clip links>
- **Outcome:** <kept, rejected or no change, and why>
- **Rollback:** <revert PR or kill switch>
- **Next action:** <what the next run does>
```

## Tried-and-settled index

The top of `experiments.md`, one line per hypothesis, so a later run can resume without repeating a rejected experiment:

```markdown
| Hypothesis | Attempts | State | Last entry |
| --- | --- | --- | --- |
| <cause and change> | 1 | open · kept · closed (two failures) · reopened by David | E<n> |
```
