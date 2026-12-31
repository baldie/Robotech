#!/bin/bash
# cars.sh <dist dir name> <scene> <rep>: city scenes where parked cars are knocked about (Mach E56). NOPROF=1 for times.
S=/tmp/claude-0/-home-user-Robotech/ff6a8450-7895-5f7e-ab7c-639ebc01087a/scratchpad; B=city
case $2 in
 drive) P="go:900:+KeyW"; Q="&shotdrive=whole";;
 weave) P="go:120:+KeyW,l:40:+KeyA,r:80:-KeyA:+KeyD,l2:80:-KeyD:+KeyA,r2:80:-KeyA:+KeyD,l3:80:-KeyD:+KeyA,r3:80:-KeyA:+KeyD,s:200:-KeyD"; Q="&shotdrive=whole";;
 walk) P="go:900:+KeyW"; Q="&at=carside";;
 ram) P="in:18,f:3:KeyF,go:109:+ShiftLeft:+KeyD,a:9:-KeyD,b:6:+KeyA,c:38:-KeyA,d:6:+KeyD,on:700:-KeyD"; Q="&at=chase&shotpilot=205.68:0:292.51:87.2";;
 rambend) P="in:18,f:3:KeyF,go:109:+ShiftLeft:+KeyD,a:9:-KeyD,b:6:+KeyA,c:38:-KeyA,d:6:+KeyD,on:120:-KeyD,e:60:+KeyA,g:120:-KeyA,h:60:+KeyD,i:300:-KeyD"; Q="&at=chase&shotpilot=205.68:0:292.51:87.2";;
 getin) P="in:120,f:3:KeyF,go:120"; Q="&at=chase&shotpilot=205.68:0:292.51:87.2";;
 street) B=earth; P="go:900:+KeyW"; Q="&shotdrive=whole";;
esac
n=$1-$2-$3; s=$(date +%s); cd $S/new
STEP=17 BIOME=$B PLAN="$P" timeout 280 npx tsx tools/perf/streetRun.ts $S/$1 $S/r/$n phone "&biomecard=on&death=off$Q" > $S/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^phone' $S/r/$n.txt | cut -c1-90)"
