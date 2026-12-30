#!/bin/bash
# live.sh <sha>: build it in its own worktree, then one Earth load: live heap
export GIT_LFS_SKIP_SMUDGE=1; cd /home/user/Robotech; W=/tmp/claude-0/-home-user-Robotech/80212b3b-127d-55b9-abcd-27266373a636/scratchpad/b-$1
[ -d $W ] || { git worktree add -q --detach $W $1; ln -s /home/user/Robotech/node_modules $W/node_modules; }
[ -f $W/dist/index.html ] || (cd $W; npx vite build > /tmp/claude-0/-home-user-Robotech/80212b3b-127d-55b9-abcd-27266373a636/scratchpad/b-$1.txt 2>&1) || { echo "$1 build failed"; exit 1; }
cd /tmp/claude-0/-home-user-Robotech/80212b3b-127d-55b9-abcd-27266373a636/scratchpad/main; timeout 120 npx tsx tools/perf/loadAlloc.ts $W/dist /tmp/claude-0/-home-user-Robotech/80212b3b-127d-55b9-abcd-27266373a636/scratchpad/r/live-$1.txt
