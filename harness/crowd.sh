#!/bin/bash
# crowd.sh <scouts> <rep>: transform, salvo, 200 frames after, 17 ms frames, phone settings
cd /home/user/Robotech
STEP=17 BIOME=earth PLAN="lift:110,x:4:+KeyX,armour:62:-KeyX,fire:3:+KeyZ,after:240:-KeyZ" timeout 170 npx tsx tools/perf/streetRun.ts /tmp/claude-0/-home-user-Robotech/55ce6b5c-4c03-560f-b550-5f00ae10465e/scratchpad/dist /tmp/claude-0/-home-user-Robotech/55ce6b5c-4c03-560f-b550-5f00ae10465e/scratchpad/r/c$1-$2 phone "&biomecard=on&saddlegun=off&shotbunch=$1" > /tmp/claude-0/-home-user-Robotech/55ce6b5c-4c03-560f-b550-5f00ae10465e/scratchpad/r/c$1-$2.txt 2>&1
echo "c$1-$2 rc=$? $(grep -h '^biomeReady\|^phone' /tmp/claude-0/-home-user-Robotech/55ce6b5c-4c03-560f-b550-5f00ae10465e/scratchpad/r/c$1-$2.txt | tr '\n' ' ')"
