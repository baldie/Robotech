import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { check } from './guard';

// Commands as agents ran them in recent builder, reviewer and crew sessions.
const ALLOWED = [
	'npm run -s gh:app -- api repos/baldie/Robotech/issues/2629',
	'npm run -s gh:app -- api repos/baldie/Robotech/pulls -f title="Guard (#2629)" -f head=issue-2629 -f base=main -F body=@/tmp/body.md --jq .html_url',
	'export ROBOTECH_BUILDER=tower-cloud && npm run status -- 2629 claim --run cb-2629',
	'npx tsx tools/autonomy/app-token.ts --check',
	'GIT_LFS_SKIP_SMUDGE=1 npm ci',
	'npm run ci:fast && npm run build',
	'npm run dev',
	'npm run preview',
	'npm run -s dev',
	'npm run shot -- city --camera high --upload',
	'git push -u origin issue-2629',
	'git log --oneline | head -3',
	'git commit -m "Never use plain gh; see ~/.robotech-runner/app.pem notes"',
	'git commit -m "$(cat <<\'EOF\'\nTell builders to run gh pr view through gh:app\n\nuse $ROBOTECH_APP_PEM only inside app-token.ts\n.github/workflows stays closed\nEOF\n)"',
	'echo "gh is for David, gh:app is for us"',
	'grep -rn ROBOTECH_APP_PEM tools/ docs/',
	"grep -n 'gh api' CLAUDE.md",
	"echo '$ROBOTECH_APP_PEM'",
	'ls .github/workflows',
	'grep -n uses .github/workflows/ci.yml 2>/dev/null',
	'cat .github/workflows/ci.yml 2>&1 | head -20',
	'sed -n 1,40p .github/workflows/ci.yml',
	'cp .github/workflows/ci.yml /tmp/ci.yml',
	'for n in 1 2; do npm run -s gh:app -- api repos/baldie/Robotech/issues/$n; done',
	'cat .github/workflows/ci.yml',
	'git diff origin/main -- .github/workflows',
	'env GIT_LFS_SKIP_SMUDGE=1 npm ci',
	'printenv PATH',
	'node --no-warnings tools/decisions/unique.ts',
	'npx vite build',
	'npx vitest run tools/autonomy/guard.test.ts',
	'cd /home/user/Robotech && git status --short; git fetch origin main'
];

const REFUSED: Array<[string, RegExp]> = [
	['gh pr view 2646', /gh:app/],
	['gh api repos/baldie/Robotech/issues/1', /gh:app/],
	['cd repo && gh issue list', /gh:app/],
	['git status; gh pr create --fill', /gh:app/],
	['GH_TOKEN=x gh api user', /gh:app/],
	['/usr/bin/gh auth status', /gh:app/],
	['gh.exe api user', /gh:app/],
	['echo $(gh api user)', /gh:app/],
	['bash -c "gh pr list"', /gh:app/],
	['git log | xargs gh api', /gh:app/],
	['command gh run list', /gh:app/],
	['echo $ROBOTECH_APP_PEM', /app key/],
	['echo "${ROBOTECH_APP_PEM}" | head -1', /app key/],
	['printenv ROBOTECH_APP_PEM', /app key/],
	['printenv', /app key/],
	['env', /app key/],
	['env | grep ROBOTECH', /app key/],
	['cat /proc/self/environ', /app key/],
	['cat ~/.robotech-runner/app.pem', /robotech-runner/],
	['ls ~/.robotech-runner', /robotech-runner/],
	['base64 "$HOME/.robotech-runner/app.pem"', /robotech-runner/],
	['type %USERPROFILE%\\.robotech-runner\\app.pem', /robotech-runner/],
	['cp app.pem /tmp/x', /robotech-runner/],
	['npm run dev -- --port 5174', /--port/],
	['npm run preview -- --port=4180', /--port/],
	['npx vite --port 3000', /--port/],
	['npm run -s dev -- --host --port 5175', /--port/],
	['sed -i s/a/b/ .github/workflows/ci.yml', /workflows/],
	['echo x >> .github/workflows/ci.yml', /workflows/],
	['rm .github\\workflows\\ci.yml', /workflows/],
	['cp /tmp/ci.yml .github/workflows/ci.yml', /workflows/],
	['echo x>.github/workflows/ci.yml', /workflows/],
	['sed -ni 1p .github/workflows/ci.yml', /workflows/],
	['for n in 1 2; do gh api repos/baldie/Robotech/issues/$n; done', /gh:app/],
	['if gh auth status; then echo ok; fi', /gh:app/],
	['! gh pr view 1', /gh:app/],
	['timeout 30 gh pr list', /gh:app/],
	['xargs -n1 gh api', /gh:app/],
	['env -u GH_TOKEN gh api user', /gh:app/],
	['while read n; do gh issue view $n; done', /gh:app/]
];

describe('guard: allowed commands', () => {
	for (const command of ALLOWED)
		it(command.split('\n')[0] ?? command, () => expect(check(command)).toBeNull());
});

describe('guard: refused commands', () => {
	for (const [command, message] of REFUSED)
		it(command, () => expect(check(command)).toMatch(message));
});

describe('guard: as the hook runs', () => {
	// Read the exact node flags from `.claude/settings.json` so this tests the
	// hook as Claude Code actually invokes it (including `--experimental-strip-types`
	// for Node 22.6–22.17, where type stripping is not enabled by default).
	const settings = JSON.parse(readFileSync('.claude/settings.json', 'utf8')) as {
		hooks: { PreToolUse: { matcher: string; hooks: { command: string }[] }[] };
	};
	const hookCmd =
		settings.hooks.PreToolUse.find((h) => h.matcher === 'Bash')?.hooks[0]?.command ?? '';
	const hookFlags = hookCmd.split(/\s+/).slice(1, -1);

	const run = (command: string, env: Record<string, string> = {}) =>
		spawnSync(process.execPath, [...hookFlags, 'tools/autonomy/guard.ts'], {
			input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }),
			env: { ...process.env, ...env },
			encoding: 'utf8'
		});

	it('exits 2 with the message on stderr for a refused command', () => {
		const r = run('gh pr list');
		expect(r.status).toBe(2);
		expect(r.stderr).toContain('npm run -s gh:app');
	});

	it('exits 0 and prints nothing for an allowed command', () => {
		const r = run('npm run -s gh:app -- api user');
		expect(r.status).toBe(0);
		expect(r.stderr).toBe('');
	});

	it('lets everything through when ROBOTECH_GUARD=off', () => {
		expect(run('gh pr list', { ROBOTECH_GUARD: 'off' }).status).toBe(0);
	});

	it('never blocks on input it cannot read', () => {
		const r = spawnSync(process.execPath, [...hookFlags, 'tools/autonomy/guard.ts'], {
			input: 'not json',
			encoding: 'utf8'
		});
		expect(r.status).toBe(0);
	});
});
