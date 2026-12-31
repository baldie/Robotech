#!/bin/bash
# jetGasSun.sh <dist name> <scene> <on|off> <rep>  (Mach E60, E61). Set S to your scratchpad. A gas run counts only if its draws rise past 60 after the blast: some loads miss the pump.
S=/tmp/claude-0/-home-user-Robotech/cb1d02fe-fe81-5e4a-917b-76263d55fe40/scratchpad
cd /home/user/Robotech; DEV=phone; B=earth; T=
case $2 in
 beam) P="open:55,stand:40,out:125:+KeyD:+ShiftLeft,watch:260:-KeyD:-ShiftLeft"; Q="&saddlegun=off&death=off&shotenforcer=45";;
 crowd) P="open:55,stand:40,out:125:+KeyD:+ShiftLeft,watch:260:-KeyD:-ShiftLeft"; Q="&saddlegun=off&death=off&shotenforcer=45,crowd";;
 gas) P="open:150,s1:20:+KeyZ,r1:10:-KeyZ,s2:20:+KeyZ,r2:10:-KeyZ,s3:20:+KeyZ,r3:10:-KeyZ,s4:20:+KeyZ,fall:320:-KeyZ"; Q="&scout=off&shotpilot=-128.05:0:221.24:267.4"; T="&gaspumps=on";;
 sun) P="open:55,lull:1900"; Q="&at=chase&wave=lull&shotcam=-80:4:3,14,90,4"; T="&sundown=on";;
 jet) B=city; P="open:100,fly:80,x:4:+KeyX,guardian:100:-KeyX,h:20:+KeyX,battloid:120:-KeyX"; Q="&at=chase&death=off"; T="&newveritech=on";;
esac
[ $3 = on ] && Q="$Q$T"
n=$1-$2-$3-$4; s=$(date +%s)
STEP=17 BIOME=$B PLAN="$P" NOPROF=$NOPROF SHOT=$SHOT PIX=$PIX timeout 400 npx tsx tools/perf/streetRun.ts $S/dist-$1 $S/r/$n $DEV "&biomecard=on$Q" > $S/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' $S/r/$n.txt | tr '\n' ' ') links:$(grep -c '^link' $S/r/$n.txt)"
