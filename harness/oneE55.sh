#!/bin/bash
# one.sh <dist name> <rep>: wave 11 lands, phone settings, readable build
cd /home/user/Robotech; s=$(date +%s); n=$1-$2
STEP=17 BIOME=earth PLAN="land:1900" timeout 280 npx tsx tools/perf/streetRun.ts /tmp/claude-0/-home-user-Robotech/8145cbd5-83f6-5aa4-b0c7-1558c55b5451/scratchpad/$1 /tmp/claude-0/-home-user-Robotech/8145cbd5-83f6-5aa4-b0c7-1558c55b5451/scratchpad/r/$n phone "&biomecard=on&at=chase&wave=11&death=off&saddlegun=off" > /tmp/claude-0/-home-user-Robotech/8145cbd5-83f6-5aa4-b0c7-1558c55b5451/scratchpad/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' /tmp/claude-0/-home-user-Robotech/8145cbd5-83f6-5aa4-b0c7-1558c55b5451/scratchpad/r/$n.txt | tr '\n' ' ')"
