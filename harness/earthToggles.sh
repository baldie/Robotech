#!/bin/bash
# arm.sh <scene> <on|off> <rep>
S=/tmp/claude-0/-home-user-Robotech/e39f86b6-9919-532f-9111-d60e466676f7/scratchpad
case $1 in
 dust) P='ride:280:+KeyW:+ShiftLeft'; Q='&at=edge&shotdrive=whole&shotcam=pilot,7,~200,-12'; T='&dusttrails=on';;
 eye) P='peek:150'; Q='&shotpeek=8:1&shotpilot=-111.5:0.3:40:0&shotcam=-99.5:1.4:42,4.6,294,-3'; T='&searchingeye=on';;
 birds) P='still:5,start:3:+KeyF,up:100:-KeyF'; Q='&scout=off&shotpilot=-181.5:0:-2.5:0&shotcam=-149.3:15:16,24,75,14'; T='&birds=on';;
esac
[ $2 = on ] && Q="$Q$T"
cd /home/user/Robotech
BIOME=earth PLAN="$P" timeout 170 npx tsx tools/perf/streetRun.ts $S/dist $S/r/$1-$2-$3 phone "&biomecard=on$Q" > $S/r/$1-$2-$3.txt 2>&1
echo "$1-$2-$3 rc=$? $(grep -h '^biomeReady\|^phone' $S/r/$1-$2-$3.txt | tr '\n' ' ')"
