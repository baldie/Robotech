# tools/shot

Rules for shot scenarios, moved here from the root `CLAUDE.md` (#1422). The root
file and `CONSTITUTION.md` still apply.

## Shot scenarios and URL words

A moment is a scenario in
`tools/shot/scenarios.ts`: URL words that core stages on the new run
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
