#!/bin/bash
# one.sh <Robotech|pr|bare> <scene> <rep>  (Mach E52; readable builds in <dir>/distN)
S=/tmp/claude-0/-home-user-Robotech/a2d3a85b-6aec-595a-a73e-9fdd4eac262a/scratchpad
case $2 in
 town) P="lead:100,go:330:+KeyW:+ShiftLeft"; Q="&shotdrive=whole&saddlegun=off";;
 fall) P="fall:560"; Q="&saddlegun=off&shotbunch=16&death=off&shotruin=near:falling";;
 w11) P="land:2400,town:330:+KeyW:+ShiftLeft,fire:3:+KeyZ,after:100:-KeyZ"; Q="&at=chase&wave=11&death=off&saddlegun=off";;
 w11s) P="land:2400,town:330:+KeyW:+ShiftLeft,fire:3:+KeyZ,after:100:-KeyZ"; Q="&at=chase&wave=11&death=off&saddlegun=off&bigger=off";;
esac
n=$1-$2-$3; s=$(date +%s); cd /home/user/Robotech
STEP=17 BIOME=earth PLAN="$P" timeout 280 npx tsx tools/perf/streetRun.ts /home/user/$1/distN $S/r/$n phone "&biomecard=on$Q" > $S/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' $S/r/$n.txt | tr '\n' ' ')"
