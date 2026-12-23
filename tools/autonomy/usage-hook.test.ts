import { describe, expect, it } from 'vitest';
import {
	appendLine,
	buildLine,
	pushLine,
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
			() => ((touched = true), true)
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
			(x) => (pushed.push(x), true)
		);
		expect(pushed).toHaveLength(1);
	});
});

describe('pushLine', () => {
	const l = { session: 's1', role: 'r' } as UsageLine;
	it('retries after a lost race', () => {
		let puts = 0;
		const ok = pushLine(l, (args) => {
			if (args.includes('PUT')) return { status: ++puts < 2 ? 1 : 0, out: '' };
			return { status: 0, out: JSON.stringify({ content: '', sha: 'abc' }) };
		});
		expect(ok).toBe(true);
		expect(puts).toBe(2);
	});
});
