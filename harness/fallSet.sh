#!/bin/bash
cd /home/user/Robotech; export STEP=17 BIOME=earth; B="&biomecard=on&saddlegun=off"
run() { PLAN="$2" timeout 110 npx tsx tools/perf/streetRun.ts /tmp/h/distM /tmp/h/r/$1 phone "$B$3" > /tmp/h/r/$1.txt 2>&1; echo "$1 rc=$? $(grep -h ^phone /tmp/h/r/$1.txt)"; }
for i in 1 2 3; do
 run none-$i fall:620 "&shotbunch=16"
 run one-$i fall:620 "&shotbunch=16&shotruin=11:falling"
 run two-$i fall:620 "&shotbunch=16&shotruin=11:falling:22"
 run srch-$i "wait:130,shot:3:+KeyZ,search:700:-KeyZ" "&bigger=waves&shotsoldier=119"
 run ctl-$i "wait:833" "&bigger=waves&shotsoldier=119"
done
