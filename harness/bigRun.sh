#!/bin/bash
# run.sh <name> <frames> <query> : one load, phone settings, 17 ms fake frames
cd /tmp/h/wt; export STEP=17 BIOME=earth; s=$(date +%s)
PLAN="${PLAN:-wait:$2}" timeout 110 npx tsx tools/perf/streetRun.ts ${DIST:-/tmp/h/distX} /tmp/h/r/$1 phone "&biomecard=on&saddlegun=off$3" > /tmp/h/r/$1.txt 2>&1
echo "$1 rc=$? $(($(date +%s)-s))s $(grep -h ^phone /tmp/h/r/$1.txt)"
