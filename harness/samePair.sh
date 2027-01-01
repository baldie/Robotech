#!/bin/bash
# Two builds side by side with FROZEN=1 and PIX/SHOT stills, then diff the PNGs (E62). Only loads run together compare; two of one build run apart differ.
# run() { NOPROF=1 FROZEN=1 SHOT=1 PIX=252,270 STEP=17 BIOME=earth PLAN="$P" npx tsx tools/perf/streetRun.ts $S/dist-$1 $S/r/same-$1 phone "$Q"; }; run main & run fix & wait
