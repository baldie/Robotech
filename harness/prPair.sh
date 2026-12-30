#!/bin/bash
# one.sh <N|O> <scene> <rep>: N = #3851, O = its merge base (43f8a2a5)
S=/tmp/claude-0/-home-user-Robotech/fcbb247a-2504-58f8-acae-dffd7f154b1c/scratchpad
[ $1 = N ] && D=$S/nat/dist || D=$S/natbase/dist
case $2 in
 town) P="lead:100,go:330:+KeyW:+ShiftLeft"; Q="&shotdrive=whole&saddlegun=off";;
 salvos) P="lead:100,go:60:+KeyW:+ShiftLeft,x:4:-KeyW:-ShiftLeft:+KeyX,armour:62:-KeyX,a:3:+KeyZ,b:70:-KeyZ:+KeyW,c:3:+KeyZ,d:70:-KeyZ:+KeyD,e:3:+KeyZ,f:70:-KeyZ"; Q="&shotdrive=whole&saddlegun=off&shotbunch=16&death=off";;
esac
cd /home/user/Robotech; n=$1-$2-$3; s=$(date +%s)
STEP=17 BIOME=earth PLAN="$P" timeout 150 npx tsx tools/perf/streetRun.ts $D $S/r/$n phone "&biomecard=on$Q" > $S/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' $S/r/$n.txt | tr '\n' ' ') links:$(grep -c '^link' $S/r/$n.txt)"
