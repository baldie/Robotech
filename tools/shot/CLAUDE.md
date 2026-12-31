# tools/shot

Shot scenarios. The root `CLAUDE.md` and `CONSTITUTION.md` still apply.

Other `npm run shot` flags: `--locked` shoots a friend's device (#1597; unlocked by default); `--camera <target>,<dist>,<yaw>,<pitch>` aims the
eye; `--frames N` adds a strip; `--said beacon,foot` prints the page's data-*
words; `--check` is the 5-frame timing check. `--list` names the moments (the
Destroid's volley on marked pods, a building at each ruin stage, a flat's
kitchen, the bunker stair, …); a raw query works too.

## The check sheet (#3246)

`npm run sheet -- <model>`: one picture of a model from eight places (front, back,
both sides, front and back three-quarter, straight above and below), all at one
scale with no perspective, its height, width and depth in metres, triangles and
draws on top, a 1 m bar in each (10 cm under a metre) and a line a metre on the ground. No build
needed; about 5 s. `<model>` is a "Model preview" word (`--list`), which adds
every pose under the eight; a model id in `public/assets/manifest.json`; or a
path to any GLB in the repo. Writes `test-results/sheet/<model>.png`; `--upload`
prints a URL.

**A new model** goes in "Model preview" (Options > Experimental) and so on the
sheet by one file and one entry: `<name>Preview.ts` beside it
(`src/render/city/shockTrooperPreview.ts` is the pattern: its acts, and the
poses the sheet draws) and a line in `modelPreviews.ts`. `createJointedModel`
(`jointedModel.ts`) runs one made by `tools/assets/blender/printed.py`, and
`modelParts.checks.ts` fails if its pieces come apart or pass through each other.
Bake it as `picked` until a wave uses it. Capture words: `?preview=<word>`,
`?previewat=<act>,<k>` holds a moment, `?previews=<n>` stands a crowd,
`?previewwith=<word>,<ahead>,<right>` stands a second one by it, for size.

## The Invid pose viewer (#4054)

`?invidpose=<caste>:<pose>` (debug only) stands any Invid in any pose the game gives it,
drawn by the game's own views from records of its own: pairs, 16 in a line-up, slow motion,
a held moment, core replays. Words, commands and how to add a pose:
`src/render/invidPoses/README.md`. Scenarios: `invid-pose-*`.

## Shot scenarios and URL words

A moment is a scenario, one file each in `tools/shot/scenarios/`
(`<name>.scenario.ts`: an `order` for `--list` and a default `{ '<name>': … }`;
`common.ts` holds the shared cities and inputs; #1810; changing an existing
scenario also updates its row in `tools/shot/scenarios.sectioned.json`, the
split's snapshot test): URL words that core stages on the new run
(`core/net/start`: `?beaconpose=`, `?shotfoes=N` pods round the beacon,
`?shotpilot=room:kitchen|living|bedroom|bunker:stair|x:y:z:yaw`), then
`stepRun` on the fixed tick; never an edit of `run` between steps. Ruin stages
(`?shotruin=near|<id>:wounded|rumbling|falling|rubble`) land the rounds a gun
would, on the first step. `?shotcam=` (`core/camera/shotCam`, view only) aims
the eye: `craft`, `pilot`, `foe[:n]`, `destroid`, `beacon`, `building:<id|near>`
or `x:y:z`, then distance, yaw (`~` from its heading), pitch, lift; distance 0
is that thing's own eyes. A new moment is one more scenario entry. In a cloud
session the API write is refused, so `--upload` pushes one commit to
`decision-media` with git plumbing instead (the working tree is left alone).
