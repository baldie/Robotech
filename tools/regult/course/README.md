# Regult obstacle course

Run `npx tsx tools/regult/course/run.ts 3 7 11` from the repository root. Each
line is a JSON array for one city. Exit 1 means at least one suspected loop or
a run error. Rerun the reported seed at the same commit and match scenario
and policy. Times are milliseconds from spawn. A negative firstMs means no shot.

The CI sweep uses city 3. Each city pairs one open street, one street edge and
one obstructed firing lane with a still, pacing, peeking or departing opponent.
Each fight runs up to 25 seconds at 60 Hz on the Gen 3 encounter simulator.
Rules, Gen 1, Gen 2 and both archived Gen 3 run 2 tables get identical starts.
These are development cases, never held-out evidence of training quality.

The observer checks the last ten seconds twice a second. A legal shot, retreat
or gap in telemetry clears the window. It flags repeated failed wind-ups with
reversals in a small area, rapid shuttling during search or wind-up, or a search
that stays within half a metre despite a distant waypoint. These are diagnostic
thresholds, not gameplay rules. Check the reported window before changing AI.
The street-edge tests in ../occlusion separately require successful fire on
the original seed 342230. Neither suite requires a GPU or a running game.
