#!/bin/bash
# one.sh <N|O> <scene> <rep>
B=$1; W=/tmp/h/old; EX="&biomecard=on"
case $2 in
 high) P="lead:100,go:90:+KeyW:+ShiftLeft,x:4:-KeyW:-ShiftLeft:+KeyX,armour:75:-KeyX,jump:18:+Space,fire:3:+KeyZ,after:70:-KeyZ:-Space"; Q="&shotdrive=whole&saddlegun=off";;
 ride) P='lead:100,go:90:+KeyW:+ShiftLeft,brake:40:-KeyW:+KeyS,x:4:-KeyS:-ShiftLeft:+KeyX,armour:75:-KeyX,jump:4:+Space,air:60:-Space,fire:3:+KeyZ,after:70:-KeyZ'; Q='&shotdrive=whole&saddlegun=off&bootdrop=on&brakeslide=on';;
 end) P='won:290,click:90:@#victory button[data-choice="finish"],skip:60:Space,rest:1'; Q='&at=chase&wave=won&shotkills=13&scores=off';;
 four) P='set:200'; Q='&at=chase&wave=4&bigger=waves';;
 pull) P='still:20,pull:150:+KeyF'; Q='&scout=off&shotflower=0:ripe&flowershelter=on';;
 door) P='lead:100,shot:60:KeyZ,walk:90:+KeyW'; Q='&shotpilot=-22.93:0:9.6:0';;
 mine) P='lead:100,p:20:+KeyF,go:120:-KeyF:+KeyW:+KeyA:+ShiftLeft'; Q='&scout=off&shotmines=on&shotpilot=-184.2:0:1.9:90&shotruin=10:falling';;
 town) P="lead:100,go:330:+KeyW:+ShiftLeft"; Q="&shotdrive=whole&saddlegun=off";;
 guns) P="lead:100,x:4:+KeyX,armour:62:-KeyX,a:3:+KeyZ,b:40:-KeyZ,c:90:+KeyQ:+KeyD,d:3:+KeyZ,e:60:-KeyZ:-KeyD:+KeyA"; Q="&saddlegun=off&shotbunch=16";;
 salvos) P="lead:100,go:60:+KeyW:+ShiftLeft,x:4:-KeyW:-ShiftLeft:+KeyX,armour:62:-KeyX,a:3:+KeyZ,b:70:-KeyZ:+KeyW,c:3:+KeyZ,d:70:-KeyZ:+KeyD,e:3:+KeyZ,f:70:-KeyZ:-KeyD:+KeyA,g:3:+KeyZ,h:70:-KeyZ"; Q="&shotdrive=whole&saddlegun=off&shotbunch=16&death=off";;
 saddle) P="lead:100,go:300:+KeyW:+KeyQ"; Q="&shotdrive=whole";;
esac
cd $W; n=$B-$2-$3; s=$(date +%s)
STEP=17 BIOME=earth PLAN="$P" timeout 115 npx tsx tools/perf/streetRun.ts /tmp/h/dist$B /tmp/h/r/$n phone "$EX$Q" > /tmp/h/r/$n.txt 2>&1
echo "$n rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' /tmp/h/r/$n.txt | tr '\n' ' ') plays:$(grep -c '^link' /tmp/h/r/$n.txt)"
