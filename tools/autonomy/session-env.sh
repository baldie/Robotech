#!/bin/sh
# SessionStart hook (#2632, item 3 of #2307). Claude Code runs it when a session
# starts, here and in cloud sessions. It writes exports to CLAUDE_ENV_FILE so
# every later shell command has them:
#
#   ROBOTECH_BUILDER   tower-cloud when CLAUDE_CODE_REMOTE is set, else
#                      tower-local. A value already set wins (lark-cloud,
#                      keel-cloud, mach-cloud set their own).
#   GIT_LFS_SKIP_SMUDGE=1   skip Git LFS downloads (CLAUDE.md, "Git LFS").
#                      A value already set wins.
#
# It never runs `npm ci`: that costs a minute on sessions that never build.
# No file: nothing to write, so exit quietly.
[ -n "$CLAUDE_ENV_FILE" ] || exit 0
if [ -n "$CLAUDE_CODE_REMOTE" ]; then kind=tower-cloud; else kind=tower-local; fi
{
	echo "export ROBOTECH_BUILDER=\"\${ROBOTECH_BUILDER:-$kind}\""
	echo 'export GIT_LFS_SKIP_SMUDGE="${GIT_LFS_SKIP_SMUDGE:-1}"'
} >>"$CLAUDE_ENV_FILE"
exit 0
