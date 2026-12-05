# Placeholder audio

Seven sounds, **synthesised from scratch** by a Python script for this project
— oscillators, filtered noise and envelopes. No sample libraries, no recordings,
nothing from Macross or Robotech. There is no third-party rights question
attached to any of them, which is the point: the slice can be judged with sound
without anyone first deciding the IP-audio question.

They are deliberately generic. They exist so that atmosphere can be assessed at
all, not because they are the right sounds.

| File | Used for |
|---|---|
| `engine-loop` | Veritech thrusters. Seamless 2 s loop — every partial completes a whole number of cycles. |
| `boost` | Throttle surge |
| `catapult` | Beat 3, the launch |
| `radar-ping` | Beat 5, contact |
| `target-lock` | Intruder acquired |
| `hull-graze` | Soft collision with the SDF-1 |
| `door-slam` | Beat 7, the doors |

## Formats

Each sound ships as `.ogg` (Vorbis) and `.m4a` (AAC). Ogg is smaller; AAC is
there because Safari's Vorbis support has historically been unreliable,
especially on iOS. Pick per-browser at load time rather than assuming. Mobile
is out of the slice today, so this only matters later — which is exactly when
it would otherwise be discovered the hard way.

## Replacing them

Swap the files, keep the names. Nothing in the code should know what a sound
is made of. If original IP audio is later authorised, that is a file swap and
not a code change — see `Decisions/` and the thin-slice design.
