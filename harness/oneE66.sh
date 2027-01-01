#!/bin/bash
# one.sh <name> <query> : settle 43 s, run into town on foot firing, 17 ms frames, phone page
cd /home/user/Robotech
s=$(date +%s)
STEP=17 BIOME=earth PLAN="${PLAN:-land:1300,go:200:+KeyW:+ShiftLeft,fight:600:+KeyF}" timeout 280 npx tsx tools/perf/streetRun.ts ${D:-/tmp/claude-0/-home-user-Robotech/fd628909-1a4a-5945-8454-433e189aef0a/scratchpad/dist} /tmp/claude-0/-home-user-Robotech/fd628909-1a4a-5945-8454-433e189aef0a/scratchpad/r/$1 phone "&biomecard=on&at=chase&death=off$2" > /tmp/claude-0/-home-user-Robotech/fd628909-1a4a-5945-8454-433e189aef0a/scratchpad/r/$1.txt 2>&1
echo "$1 rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' /tmp/claude-0/-home-user-Robotech/fd628909-1a4a-5945-8454-433e189aef0a/scratchpad/r/$1.txt | tr '\n' ' ') links:$(grep -c '^link' /tmp/claude-0/-home-user-Robotech/fd628909-1a4a-5945-8454-433e189aef0a/scratchpad/r/$1.txt)"
