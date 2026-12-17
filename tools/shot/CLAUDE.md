# tools/shot

Shot scenarios. The root `CLAUDE.md` and `CONSTITUTION.md` still apply.

Other `npm run shot` flags: `--locked` shoots a friend's device (#1597; unlocked by default); `--camera <target>,<dist>,<yaw>,<pitch>` aims the
eye; `--frames N` adds a strip; `--said beacon,foot` prints the page's data-*
words; `--check` is the 5-frame timing check. `--list` names the moments (the
Destroid's volley on marked pods, a building at each ruin stage, a flat's
kitchen, the bunker stair, …); a raw query works too.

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
