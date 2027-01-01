#!/bin/bash
# one.sh <build> <scene> <rep>  (Mach E63 on). Set S to your scratchpad.
S=/tmp/claude-0/-home-user-Robotech/eb32a86e-811b-5ed1-a136-02fcc3e3c721/scratchpad
B=earth; DEV=${DEV:-phone}
case $2 in
 royal*) P="open:60,watch:240"; Q="&saddlegun=off&death=off&shotroyal=40:${2#royal-}";;
 salvos) P="lead:100,go:60:+KeyW:+ShiftLeft,x:4:-KeyW:-ShiftLeft:+KeyX,armour:62:-KeyX,a:3:+KeyZ,b:70:-KeyZ:+KeyW,c:3:+KeyZ,d:70:-KeyZ:+KeyD,e:3:+KeyZ,f:70:-KeyZ"; Q="&shotdrive=whole&saddlegun=off&shotbunch=16&death=off";;
 city) B=city; P="open:100,fly:300:+KeyW"; Q="&at=chase&death=off";;
 citystreet) B=city; P="open:100,fly:300:+KeyW"; Q="&at=street&death=off";;
esac
n=$1-$2-$DEV-$3; s=$(date +%s); cd /home/user/w-$1  # a worktree of that build
STEP=17 BIOME=$B PLAN="$P" timeout 240 npx tsx tools/perf/${TOOL:-streetRun}.ts $S/dist-$1 $S/r/$n $DEV "&biomecard=on$Q$EX" > $S/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone\|^desktop' $S/r/$n.txt | tr '\n' ' ') links:$(grep -c '^link' $S/r/$n.txt)"
