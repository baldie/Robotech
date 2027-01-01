#!/bin/bash
# one.sh <name> <query> ; PLAN and STEP as streetRun.ts
cd /home/user/Robotech; s=$(date +%s)
STEP=17 BIOME=earth PLAN="$PLAN" timeout 280 npx tsx tools/perf/streetRun.ts ${D:-/tmp/claude-0/-home-user-Robotech/119da6f1-7b42-5a5b-ae6e-735a788a27ec/scratchpad/dist} /tmp/claude-0/-home-user-Robotech/119da6f1-7b42-5a5b-ae6e-735a788a27ec/scratchpad/r/$1 phone "&biomecard=on&at=chase&death=off$2" > /tmp/claude-0/-home-user-Robotech/119da6f1-7b42-5a5b-ae6e-735a788a27ec/scratchpad/r/$1.txt 2>&1
echo "$1 rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' /tmp/claude-0/-home-user-Robotech/119da6f1-7b42-5a5b-ae6e-735a788a27ec/scratchpad/r/$1.txt | tr '\n' ' ') links:$(grep -c '^link' /tmp/claude-0/-home-user-Robotech/119da6f1-7b42-5a5b-ae6e-735a788a27ec/scratchpad/r/$1.txt)"
