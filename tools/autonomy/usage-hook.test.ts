import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	appendLine,
	buildLine,
	pushLine,
	reasonFor,
	roleFrom,
	runHook,
	sumTranscript,
	type UsageLine
} from './usage-hook.ts';

const NOW = new Date('2026-12-23T02:00:00Z');
const asst = (id: string, model: string, u: object) =>
	JSON.stringify({
		type: 'assistant',
		message: { id, model, content: [{ text: 'SECRET TEXT' }], usage: u }
	});
const SAMPLE = [
	JSON.stringify({ type: 'user', message: { content: 'hello' } }),
	asst('m1', 'claude-sonnet-5-5', {
		input_tokens: 10,
		output_tokens: 5,
		cache_creation_input_tokens: 100,
		cache_read_input_tokens: 1000
	}),
	// m1 streamed again: counts once, the last entry wins.
	asst('m1', 'claude-sonnet-5-5', {
		input_tokens: 10,
		output_tokens: 7,
		cache_creation_input_tokens: 100,
		cache_read_input_tokens: 1000
	}),
	asst('m2', 'claude-sonnet-5-5', { input_tokens: 2, output_tokens: 3 }),
	'not json',
	asst('m3', '<synthetic>', { input_tokens: 0, output_tokens: 0 })
].join('\n');

describe('sumTranscript', () => {
	it('sums usage once per message and names the main model', () => {
		expect(sumTranscript(SAMPLE)).toEqual({
			input: 12,
			output: 10,
			cache_write: 100,
			cache_read: 1000,
			messages: 3,
			model: 'claude-sonnet-5-5'
		});
	});
	it('is empty for an empty transcript', () => {
		expect(sumTranscript('').messages).toBe(0);
	});
});

describe('buildLine', () => {
	const t = sumTranscript(SAMPLE);
	it('does nothing outside a cloud session', () => {
		expect(buildLine({}, 's1', t, NOW)).toBeNull();
	});
	it('logs ids and numbers only', () => {
		const l = buildLine(
			{ CLAUDE_CODE_REMOTE: 'true', ROBOTECH_BUILDER: 'keel-cloud', ROBOTECH_RUN: 'cb-2634' },
			's1',
			t,
			NOW
		)!;
		expect(l).toMatchObject({
			role: 'keel-cloud',
			run: 'cb-2634',
			session: 's1',
			input: 12,
			messages: 3
		});
		expect(JSON.stringify(l)).not.toContain('SECRET');
	});
	it('drops odd ids', () => {
		const l = buildLine({ CLAUDE_CODE_REMOTE: '1', ROBOTECH_BUILDER: 'a b@c.com' }, 'x y', t, NOW)!;
		expect(l.role).toBe('cloud');
		expect(l.session).toBe('unknown');
	});
});

describe('appendLine', () => {
	const l = { session: 's1' } as UsageLine;
	it('keeps one line per session, the latest', () => {
		const once = appendLine('', l);
		const twice = appendLine(once, { ...l, messages: 9 });
		expect(twice.split('\n').filter(Boolean)).toHaveLength(1);
		expect(twice).toContain('"messages":9');
		expect(
			appendLine(twice, { session: 's2' } as UsageLine)
				.split('\n')
				.filter(Boolean)
		).toHaveLength(2);
	});
});

describe('runHook', () => {
	const stdin = JSON.stringify({ session_id: 's1', transcript_path: '/t.jsonl' });
	it('never reads or pushes on a PC session', () => {
		let touched = false;
		const r = runHook(
			stdin,
			{},
			NOW,
			() => ((touched = true), SAMPLE),
			() => ((touched = true), null)
		);
		expect(r).toBeNull();
		expect(touched).toBe(false);
	});
	it('pushes one line in a cloud session', () => {
		const pushed: UsageLine[] = [];
		runHook(
			stdin,
			{ CLAUDE_CODE_REMOTE: 'true' },
			NOW,
			() => SAMPLE,
			(x) => (pushed.push(x), null)
		);
		expect(pushed).toHaveLength(1);
	});
	it('skips an unchanged turn, but tries again after a failed save', () => {
		const marks = new Map<string, number>();
		const saved = {
			has: (s: string, n: number) => marks.get(s) === n,
			mark: (s: string, n: number) => void marks.set(s, n)
		};
		const go = (result: string | null) =>
			runHook(
				stdin,
				{ CLAUDE_CODE_REMOTE: 'true' },
				NOW,
				() => SAMPLE,
				() => result,
				saved
			);
		expect(go('git failed')?.failed).toBe('git failed');
		expect(go(null)?.failed).toBeNull();
		expect(go(null)).toBeNull();
	});
});

describe('roleFrom', () => {
	const prompt = (content: unknown) => JSON.stringify({ type: 'user', message: { content } });
	const bash = (command: string) =>
		JSON.stringify({
			type: 'assistant',
			message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] }
		});
	it.each([
		['You are Keel. Follow .claude/agents/keel.md.', 'keel-cloud'],
		['Run .claude/agents/mach.md', 'mach-cloud'],
		['export ROBOTECH_BUILDER=lark-cloud first', 'lark-cloud'],
		['Your brief is tools/autonomy/builder-brief.md; then start review-brief.md', 'builder'],
		['You are an independent reviewer for the Robotech repo', 'reviewer'],
		['You are a follow-up builder for the Robotech repo', 'follow-up'],
		['You are a bug consumer for the Robotech repo', 'bug-consumer'],
		['You are the bug producer for the Robotech repo', 'bug-producer']
	])('reads %j', (text, role) => {
		expect(roleFrom(prompt(text))).toBe(role);
		expect(roleFrom(prompt([{ type: 'text', text }]))).toBe(role);
	});
	it('falls back to the crew name the session exports, never to other text', () => {
		const hello = prompt('hello');
		expect(roleFrom([hello, bash('export ROBOTECH_BUILDER=keel-cloud; ls')].join('\n'))).toBe(
			'keel-cloud'
		);
		expect(roleFrom([hello, bash('export ROBOTECH_BUILDER=secret')].join('\n'))).toBeNull();
		expect(roleFrom([hello, prompt('You are Keel')].join('\n'))).toBeNull();
	});
});

describe('reasonFor', () => {
	it('never repeats what git said', () => {
		const said = 'fatal: unable to access https://user:SECRET@host/: error: 403';
		expect(reasonFor(said)).toBe('the push to keel-data was refused');
		expect(reasonFor('SECRET')).toBe('git failed');
	});
});

describe('pushLine', () => {
	const line = (session: string, messages = 1) => ({ session, role: 'r', messages }) as UsageLine;
	let dir: string;
	let remote: string;
	const git = (...args: string[]) =>
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
			cwd: remote,
			encoding: 'utf8'
		}).trim();
	const log = () => git('show', 'keel-data:usage-cloud.jsonl').split('\n');

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'usage-hook-test-'));
		remote = dir;
		git('init', '-q', '--bare', 'remote.git');
		remote = join(dir, 'remote.git');
		writeFileSync(join(dir, 'ledger'), 'keep me');
		const blob = git('hash-object', '-w', join(dir, 'ledger'));
		const tree = execFileSync('git', ['mktree'], {
			cwd: remote,
			encoding: 'utf8',
			input: `100644 blob ${blob}\tusage.json\n`
		}).trim();
		git('update-ref', 'refs/heads/keel-data', git('commit-tree', tree, '-m', 'start'));
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	it('replaces the line on a second turn and keeps every other file', () => {
		expect(pushLine(line('s1'), remote)).toBeNull();
		expect(pushLine(line('s2'), remote)).toBeNull();
		expect(pushLine(line('s1', 9), remote)).toBeNull();
		expect(log().map((l) => JSON.parse(l))).toEqual([line('s2'), line('s1', 9)]);
		expect(git('show', 'keel-data:usage.json')).toBe('keep me');
		expect(git('rev-list', '--count', 'keel-data')).toBe('4');
	});
	it('retries a lost race on top of the winner, without a force-push', () => {
		let winner = '';
		const tries: number[] = [];
		const failed = pushLine(line('s1'), remote, (attempt) => {
			tries.push(attempt);
			if (attempt > 1) return;
			expect(pushLine(line('s2'), remote)).toBeNull();
			winner = git('rev-parse', 'keel-data');
		});
		expect(failed).toBeNull();
		expect(tries).toEqual([1, 2]);
		expect(git('rev-parse', 'keel-data^')).toBe(winner);
		expect(log().map((l) => JSON.parse(l).session)).toEqual(['s2', 's1']);
	});
	it('the script itself exits 0 with one short reason when it cannot save', () => {
		const transcript = join(dir, 't.jsonl');
		writeFileSync(transcript, SAMPLE);
		const project = join(dir, 'project');
		execFileSync('git', ['init', '-q', project]);
		const gone = join(dir, 'SECRET-gone.git');
		execFileSync('git', ['remote', 'add', 'origin', gone], { cwd: project });
		// Read the exact node flags from `.claude/settings.json` so this tests the
		// hook as Claude Code actually invokes it (including `--experimental-strip-types`
		// for Node 22.6–22.17, where type stripping is not enabled by default).
		const settings = JSON.parse(
			readFileSync(resolve(import.meta.dirname, '../../.claude/settings.json'), 'utf8')
		) as { hooks: { Stop: { hooks: { command: string }[] }[] } };
		const hookCmd = settings.hooks.Stop[0]?.hooks[0]?.command ?? '';
		const hookFlags = hookCmd.split(/\s+/).slice(1, -1);
		const run = (remoteFlag: string) =>
			spawnSync(process.execPath, [...hookFlags, resolve(import.meta.dirname, 'usage-hook.ts')], {
				encoding: 'utf8',
				input: JSON.stringify({ session_id: 'test-gone', transcript_path: transcript }),
				env: { ...process.env, CLAUDE_CODE_REMOTE: remoteFlag, CLAUDE_PROJECT_DIR: project }
			});
		const cloud = run('true');
		expect(cloud.status).toBe(0);
		expect(JSON.parse(cloud.stdout).systemMessage).toMatch(/^Usage log not saved: [\w -]+\.$/);
		expect(cloud.stdout + cloud.stderr).not.toContain('SECRET');
		const pc = run('');
		expect([pc.status, pc.stdout, pc.stderr]).toEqual([0, '', '']);
	});
});
