#!/bin/bash
# one.sh <build> <scene> <rep>
S=/tmp/claude-0/-home-user-Robotech/80212b3b-127d-55b9-abcd-27266373a636/scratchpad
case $2 in
 town) P="lead:100,go:330:+KeyW:+ShiftLeft"; Q="&shotdrive=whole&saddlegun=off";;
 four) P='set:200'; Q='&at=chase&wave=4';;
 ride) P='lead:100,go:90:+KeyW:+ShiftLeft,brake:40:-KeyW:+KeyS,x:4:-KeyS:-ShiftLeft:+KeyX,armour:75:-KeyX,jump:4:+Space,air:60:-Space,fire:3:+KeyZ,after:70:-KeyZ'; Q='&shotdrive=whole&saddlegun=off&bootdrop=on&brakeslide=on';;
 salvos) P="lead:100,go:60:+KeyW:+ShiftLeft,x:4:-KeyW:-ShiftLeft:+KeyX,armour:62:-KeyX,a:3:+KeyZ,b:70:-KeyZ:+KeyW,c:3:+KeyZ,d:70:-KeyZ:+KeyD,e:3:+KeyZ,f:70:-KeyZ"; Q="&shotdrive=whole&saddlegun=off&shotbunch=16&death=off";;
 *) P="$PLANX"; Q="$QX";;
esac
n=$1-$2-$3; s=$(date +%s); cd $S/main
STEP=17 BIOME=earth PLAN="$P" timeout 170 npx tsx tools/perf/streetRun.ts $S/$1/dist $S/r/$n phone "&biomecard=on$Q" > $S/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' $S/r/$n.txt | tr '\n' ' ') links:$(grep -c '^link' $S/r/$n.txt)"
