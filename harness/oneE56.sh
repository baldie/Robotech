#!/bin/bash
# one.sh <old|new> <scene> <rep>  (Mach E56)
S=/tmp/claude-0/-home-user-Robotech/ff6a8450-7895-5f7e-ab7c-639ebc01087a/scratchpad
case $2 in
 w11) P="land:1900,town:330:+KeyW:+ShiftLeft,fire:3:+KeyZ,after:100:-KeyZ"; Q="&at=chase&wave=11&death=off&saddlegun=off";;
 salvo) P="lift:110,x:4:+KeyX,armour:62:-KeyX,fire:3:+KeyZ,after:240:-KeyZ"; Q="&saddlegun=off&shotbunch=16&death=off";;
esac
n=$1-$2-$3; s=$(date +%s); cd /tmp/claude-0/-home-user-Robotech/ff6a8450-7895-5f7e-ab7c-639ebc01087a/scratchpad/$1
STEP=17 BIOME=earth PLAN="$P" timeout 280 npx tsx tools/perf/streetRun.ts /tmp/claude-0/-home-user-Robotech/ff6a8450-7895-5f7e-ab7c-639ebc01087a/scratchpad/dist-$1 $S/r/$n phone "&biomecard=on$Q" > $S/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' $S/r/$n.txt | tr '\n' ' ')"
