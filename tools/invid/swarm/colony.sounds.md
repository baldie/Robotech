# What is heard of what the Invid notice

Sparse sounds on top of the curiosity of [`colony.curiosity.md`](colony.curiosity.md) (#4064; the
design is [`colony-v2.md`](colony-v2.md), section 5). Only a tool turns that curiosity on, so
nobody hears any of this in the game yet, and Earth's Directed C sounds as it did.

```
npx tsx tools/invid/swarm/colony.sounds.ts --scene repeat --voice crab --wav test-results/repeat.wav
npx tsx tools/invid/swarm/colony.sounds.ts --scene repeat --voice off
npx tsx tools/invid/swarm/colony.sounds.ts --scene crowd --voice crab
npx tsx tools/invid/swarm/colony.sounds.ts --scene repeat --voice crab --at -120,200
npx vitest run src/core/earth/colony/cues src/core/audio/invidReactions src/ui/invidAudio tools/invid/swarm/colony.sounds
```

The first two are one replay with and without sound: the same `shows` and the same `digest`.
`--at` is where you listen from (x,z in metres). Scenes are those of `colony.curious.ts`, and
`crowd`: sixteen that see one flash together.

## How it goes

1. **Core says what shows.** `cues.ts` compares each Invid's `expressionOf` before and after the
   step, and puts a change in `RunStep.invidCues`: `startle`, `curious`, `wary`, `lost` or
   `settle`. So a sound never says what the body does not, and the body never needs the sound.
   It is in the step and never in the run: nothing in core can read it back.
2. **`invidReactions.ts` picks.** At most one a step, by the rules below.
3. **The Scouts' voice plays it** (`invidAudio.ts`), by its own distances, number of voices and
   bus, so mute, pause, a hidden tab, being down and walls cover it as they do the rest.

| Rule | Value (`REACTIONS`), all guesses David has not heard |
|---|---|
| Of several at once | the nearest one |
| Rest after any | 4 s |
| Rest for the same Invid | 15 s |
| Only what is news to it | newness of 0.9 or over: a repeat is silent until it has forgotten |
| Gives way to one that finds you, loses you, raises its claw or uses its guns | 3 s |
| Carries | as the voice's `lost`: full within 7 m, gone by 70 m |

## What sounds today

| What it does | Sound |
|---|---|
| Finds **you** (a real alert) | what plays already (`invidAlert.ts`): nothing added |
| A Scout loses what it went to see | the `lost` click of the Invid voice, only if one is picked in Options > Experimental > Invid voice (#3433) |
| All the rest | silent |

David picked none of the three voices (#3748), so none is used unless a player picks one. His own
sounds (#3956, #3747) say other things (an engine, digging, bursting out, pods, a big one going
down, a shot), and are not borrowed.

## Missing sounds

Each is a silent hook: `missing()` in `invidReactions.ts` gives its name, and the replay counts
them under `silent`. This is a list and not a request: David's own is #3748, and none of these
is on it. To fill one, it needs a player for the file as well as its line in `REACTION_SOUNDS`.

| File | When | About |
|---|---|---|
| `earth_scout_curious` | it looks up at something new and cannot tell what | 0.4 s, quiet, questioning |
| `earth_scout_startle` | something strong, just now: it starts and freezes | 0.3 s, short and dry |
| `earth_scout_wary` | it draws off from a thing | 0.5 s, low |
| `earth_scout_lost` | what it was after is gone (today's sounds have none) | 0.5 to 1 s, a short questioning click |
| `earth_scout_settle` | it is through, and goes back to its rounds | 0.5 s, the softest of them |

The bigger Invid show `startle`, `curious`, `lost` and `settle` too, and have none of them:
`earth_soldier_…`, `earth_trooper_…`, `earth_enforcer_…`, `earth_battloid_…`. *Builder's pick:*
they are fine without. #3748 already says that a Scout losing you is fine without a sound.

## Known gaps

- Nobody has listened to it: the replay measures which sounds play and how loud.
- The replay has the reactions alone, without steps, wind or music.
- If one Invid is heard, another that does the same within 4 s is not, even on your other side.
