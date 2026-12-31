#!/bin/bash
# one.sh <dist name> <scene> <card|nocard> <rep>  (Mach E58: the nightly PC fights, run here)
S=/tmp/claude-0/-home-user-Robotech/71fe9a23-30a6-5531-ad1e-8fb559abf66d/scratchpad; cd /home/user/Robotech
case $2 in
 barrage) B=city; P="barrage:200"; Q="&at=chase&beaconpose=strike&beaconfire=1400&shotfoes=6&death=off";;
 scouts) B=earth; P="transform:4:+KeyX,armour:62:-KeyX,salvo:3:+KeyZ,land:120:-KeyZ"; Q="&saddlegun=off&death=off&shotbunch=16";;
 fight) B=earth; P="open:55,settle:40,transform:4:+KeyX,armour:62:-KeyX,salvo:3:+KeyZ,land:120:-KeyZ"; Q="&saddlegun=off&death=off&shotbunch=16";;
 shell) B=city; P="barrage:240"; Q="&at=chase&beaconpose=strike&beaconfire=1400&shotfoes=6&death=off";;
esac
[ $3 = card ] && Q="&biomecard=on$Q"
n=$1-$2-$3-$4; s=$(date +%s)
STEP=17 BIOME=$B PLAN="$P" NOPROF=$NOPROF timeout 420 npx tsx tools/perf/streetRun.ts $S/dist-$1 $S/r/$n desktop "$Q" > $S/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^desktop' $S/r/$n.txt | tr '\n' ' ')"
