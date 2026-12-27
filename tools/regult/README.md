# Regult choice experiment

Developer tools for #2098–2100. The game ships a compact policy: every walking Regult plays by Patient Gen 2 (#3290). The encoder and training code stay outside the game. The goal is to test whether a small pretrained choice model can learn five tactical preferences. This experiment uses short authored observations with a single preferred answer. No game simulator or player data is involved.

## Reproduce

Use Node 24, curl, Python 3.12 and an isolated environment with PyTorch installed. The default requires a CUDA build and a visible GPU. For a CPU run add `--device cpu` to the training command. Output must be a new directory outside the checkout.

```sh
python tools/regult/test_lab.py
python tools/regult/train.py --out ../regult-run
python -m pip install playwright
python -m playwright install chromium
python tools/regult/benchmark.py ../regult-run
```

Both model commands fetch [TinyDecide](https://huggingface.co/TheREZOR/TinyDecide) by TheREZOR (Apache-2.0) at a fixed revision. To reuse downloads, pass `--source PATH` pointing to the original tinydecide.js, meta.json and model.bin. Both paths check all three SHA-256 digests before execution. The temporary copy adds a hook to capture normalized answer and option vectors. No third-party weights or runtime are checked in. Keep generated weights local pending distribution review.

## Inspect

- `extract.mjs` defines the datasets. Five observations per action, each with eight context variations and seeded option shuffling, train the two pretrained projection matrices. Ten earlier benchmark observations stay outside the gradient updates. They are known examples, with related wording in training, so treat this as a smoke test.
- `train.py` freezes the encoder, checks the original logits, takes 60 AdamW steps and checks the exported matrices against a separate JavaScript implementation. The report's training seconds exclude extraction, initialization and validation.
- `head.json` contains the two updated matrices. It requires the original encoder. `report.json` records reference errors, device, before/after correct counts and individual predictions.
- `benchmark.py` serves temporary files on loopback and runs a Chromium module worker. Use `--chrome PATH` for a local executable or `--rounds 1` to skip rotations. `browser.json` records each choice in original action order. Each pair shares the same encoder output. Timing covers the first full answer with original weights, excluding the second head evaluation. Load and first call are separate from warm latency.
- The browser benchmark varies prefix and action order. It does not measure game frame times, mobile performance, actual perception or navigation. Keep the current AI in charge until real encounters and frame budgets are validated.

## The street-edge firing scenario (#2671)

`occlusion/scenario.ts` rebuilds the street edge of David's playtest (seed 342230) in the real city: one grounded Regult whose street sees a still Veritech only up to a corner. It runs the game's own 60 Hz mover, eyes and guns under Rules, Gen 1 and Gen 2 from one identical start, in that city and its mirror image, at the reported and at full hull.

```sh
npx tsx tools/regult/occlusion/scenario.ts                      # 50 s each, as a table
npx tsx tools/regult/occlusion/scenario.ts --salts 4 --json     # four random streams each, as JSON
npx tsx tools/regult/occlusion/scenario.ts --trace --seconds 10 # every change of action, sight or gun
```

It reports time to the first shot, rounds with a clear line (`legal`), looks that ended with no shot (`empty`, and the most in a row), reversals by cause and time winding up. For a trainer, `streetEdge()` builds the scene (`mirror`, the target's place, things that block its rounds), `controllers()` loads the three policies and `encounter()` runs any `Experiment`, with a moving target and a callback per tick.

Whether the pod can finish its shot is the mover's job (`guide/footwork` `keepShot`), the same under every policy. When to look, how long to stay hidden and where to go next are left to the policy.

## Play the experiment

**Patient Gen 2** ships (#3290, David, 2026-12-26): every walking Regult in Macross City decides by it, in single player and in shared worlds. It is the 60-step table (Gen 1) plus the learned choice to give up a lost search (`gen2/README.md`), except that it searches a building it watched you enter for 8 s, set by hand (#2887). `guide/cityRoam` puts the table in the brain that the page and a server both build. Officers, bosses, siege walkers and the Male Power Armor stay on the plain rules.

`?regultlab=off` (or `rules`) is the kill switch: every Regult back on the plain rules. `on` (Gen 1), `gen2` and `patient` are debug words, for comparisons; they, or `?aiedit=on`, also mount the AI editor. Press **I** to inspect a pod or switch for this visit. A malformed table leaves the rules in charge. There is no menu entry any more, and a pick saved in the old one changes nothing.

For a separate debug setup, open the city with `?biome=city&cityseed=5&intro=0&at=chase&shotfoes=1&shotpilot=-911.48:0:-245.74:90&death=off&aiedit=on`. Open the AI editor (I) and pick one under **Regult AI**, or put `&regultlab=on` (Gen 1) `&regultlab=gen2` or `&regultlab=patient` in the link, so the same city, pod and pilot spot can be replayed under each. Close the panel to watch. Reload goes back to the link's. The pod spots you at a shop door: hold W for about four seconds to walk in while it watches, and it searches the building. Under Gen 2 it gives up about 3 s later, under Patient Gen 2 about 8 s; under Rules and Gen 1 it walks round the building's viewpoints. The earlier `regultai=off` experiment is separate.

Each Regult decides from its own record. Existing officer orders, retreats, a badly hurt pod's run (#2940), song choreography, shooting, navigation and stuck recovery keep their priority. The panel shows the last evidence, elapsed search, familiarity, the allowed choices, the objective, the scores and whether the body did what was chosen. A proposal can lose to an immediate safety condition, and the panel names it. Without a grounded pod the panel waits.

## Several at once (#3290)

`group/study.ts` plays a whole wave under Rules and Patient Gen 2 on matched seeds: whether you get away, whether pods bunch up or stand idle, and whether a wave still ends. `npx tsx tools/regult/group/study.ts --part hide --seeds 1-8` (also `wait` and `hunt`).

## The table

The training tool writes `policy.json`. The version used in play is `src/core/guide/regultPolicy.json`. Compare and test a new candidate before replacing it. Run `node --import tsx tools/regult/measure.mjs` for the isolated lookup benchmark.

The student matches softened teacher scores after reversing each option shuffle. The 25 training observations have manual annotations for visibility, a remembered lead, vulnerability, an audible distraction and familiarity. We enumerate the 32 bit combinations offline. Precedence reduces them to six distinct inputs. This makes the runtime a bounded lookup. Rules prohibit firing on unseen targets. The meaningful learned choices here are whether to withdraw when vulnerable and whether to investigate a siren. Investigation for four seconds or hearing the siren end after half a second of investigation makes alarms familiar. Other civilian objects, conflicting evidence and new song reactions are outside this trial. The existing song behavior stays in place.
