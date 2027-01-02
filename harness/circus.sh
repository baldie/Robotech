#!/bin/bash
# one.sh <old|new> <earth8|city> <rep>  (Mach E75: #4559's missile circus, an eight-missile armour salvo and the fighter's twelve)
S=/tmp/claude-0/-home-user-Robotech/867b0f41-84b8-588e-829b-0664087b42de/scratchpad; cd $S/$1
case $2 in
 earth8) B=earth; P="open:70,t:3:+KeyX,armour:81:-KeyX,s1:3:+KeyZ,fly1:260:-KeyZ,s2:3:+KeyZ,fly2:260:-KeyZ"; Q="&saddlegun=off&death=off&shotbunch=8:3";;
 early) B=earth; P="open:70,t:3:+KeyX,armour:81:-KeyX,s1:3:+KeyZ,fly1:120:-KeyZ"; Q="&saddlegun=off&death=off&shotbunch=8:3";;
 rush) B=earth; P="open:100,go:300:+KeyW:+ShiftLeft,t:4:-KeyW:-ShiftLeft:+KeyX,armour:75:-KeyX,s1:3:+KeyZ,fly1:120:-KeyZ,turn:60:+KeyD,s2:3:+KeyZ,fly2:110:-KeyZ:-KeyD"; Q="&shotdrive=whole&saddlegun=off&death=off&shotbunch=16:3";;
 city) B=city; P="lock:90,s1:3:+KeyZ,fly1:330:-KeyZ,s2:3:+KeyZ,fly2:200:-KeyZ"; Q="&at=chase&shotfoes=6&death=off";;
esac
n=$1-$2-$3-s${SEED:-5}$NOPROF; s=$(date +%s)
NOPROF=$NOPROF STEP=17 BIOME=$B PLAN="$P" timeout 400 npx tsx tools/perf/streetRun.ts $S/dist-$1 $S/r/$n phone "&biomecard=on$Q" > $S/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' $S/r/$n.txt | tr '\n' ' ')"
