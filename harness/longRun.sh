#!/bin/bash
# soak.sh <name> <dist> <query>
cd /tmp/claude-0/-home-user-Robotech/24f56d9d-3fc4-522c-828e-70654125ae85/scratchpad/new; s=$(date +%s)
STEP=17 BIOME=earth SEED=${SEED:-382460} timeout 900 npx tsx tools/perf/streetRun.ts $2 /tmp/claude-0/-home-user-Robotech/24f56d9d-3fc4-522c-828e-70654125ae85/scratchpad/r/$1 phone "&biomecard=on&at=chase&death=off$3" > /tmp/claude-0/-home-user-Robotech/24f56d9d-3fc4-522c-828e-70654125ae85/scratchpad/r/$1.txt 2>&1
echo "$1 rc=$? $(($(date +%s)-s))s $(grep -h '^biomeReady\|^phone' /tmp/claude-0/-home-user-Robotech/24f56d9d-3fc4-522c-828e-70654125ae85/scratchpad/r/$1.txt | tr '\n' ' ') links:$(grep -c '^link' /tmp/claude-0/-home-user-Robotech/24f56d9d-3fc4-522c-828e-70654125ae85/scratchpad/r/$1.txt)"
