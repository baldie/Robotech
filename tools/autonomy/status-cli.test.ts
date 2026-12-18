import { describe, expect, it } from 'vitest';
import { cardProblem, defaultWho, parseArgs, runStatus } from './status-cli.ts';
import { parseStatus, renderStatus, type RestApi } from './status.ts';

const NOW = new Date('2026-12-14T20:00:00Z');
const CLOUD = { CLAUDE_CODE_REMOTE: 'true' };

describe('parseArgs', () => {
	it('reads a claim with the default lease and owner', () => {
		const p = parseArgs(['1414', 'claim', '--run', 'ov-1414'], CLOUD, NOW);
		expect(p).toEqual({
			number: 1414,
			dryRun: false,
			cmd: { kind: 'claim', who: 'tower-cloud', run: 'ov-1414', until: '2026-12-15T02:00:00.000Z' }
		});
		expect(parseArgs(['#5', 'claim', '--run', 'r', '--hours', '1'], {}, NOW).cmd).toMatchObject({
			who: 'tower-local',
			until: '2026-12-14T21:00:00.000Z'
		});
		expect(
			parseArgs(['5', 'claim', '--run', 'r', '--until', '2026-12-15T02:30Z', '--who', 'x'], {}, NOW)
				.cmd
		).toMatchObject({ who: 'x', until: '2026-12-15T02:30:00.000Z' });
	});
	it('reads every other command', () => {
		const cmd = (...a: string[]) => parseArgs(['9', ...a], CLOUD, NOW).cmd;
		expect(cmd('release', '--waiting', '#40', '--note', 'PR #41 open')).toEqual({
			kind: 'release',
			card: 40,
			note: 'PR #41 open'
		});
		expect(cmd('hold', 'asset', 'pack', 'not', 'downloaded')).toEqual({
			kind: 'hold',
			reason: 'asset pack not downloaded'
		});
		expect(cmd('hold', 'deletes files: waiting on David', '--card', '12')).toEqual({
			kind: 'hold',
			reason: 'deletes files: waiting on David',
			card: 12
		});
		expect(cmd('hold', 'needs the boss rig', '--on', '#1771')).toEqual({
			kind: 'hold',
			reason: 'needs the boss rig',
			on: [1771]
		});
		expect(cmd('hold', 'needs both', '--on', '1771,#1773')).toMatchObject({ on: [1771, 1773] });
		expect(cmd('unhold')).toEqual({ kind: 'unhold' });
		expect(cmd('follow-up', '--run', 'fu')).toMatchObject({
			kind: 'follow-up',
			until: '2026-12-14T23:00:00.000Z'
		});
		expect(cmd('follow-up-done', '--run', 'fu')).toEqual({ kind: 'follow-up-done', run: 'fu' });
		expect(cmd('overtaken', '#88')).toEqual({ kind: 'overtaken', by: 88 });
		expect(cmd()).toBeNull();
		expect(parseArgs(['9', 'unhold', '--dry-run'], {}, NOW).dryRun).toBe(true);
	});
	it('refuses what it cannot write', () => {
		expect(() => parseArgs(['9', 'claim'], {}, NOW)).toThrow(/--run/);
		expect(() => parseArgs(['9', 'hold', 'needs his OK'], {}, NOW)).toThrow(/card/);
		expect(() => parseArgs(['x', 'claim'], {}, NOW)).toThrow(/usage/);
		expect(() => parseArgs(['9', 'grab'], {}, NOW)).toThrow(/unknown/);
		expect(() => parseArgs(['9', 'claim', '--run'], {}, NOW)).toThrow(/needs a value/);
		expect(() => parseArgs(['9', 'hold', 'x', '--on', 'soon'], {}, NOW)).toThrow(/--on/);
		expect(() => parseArgs(['9', 'hold', 'x', '--on', '9'], {}, NOW)).toThrow(/itself/);
	});
	it('names the owner from the environment', () => {
		expect(defaultWho({ ROBOTECH_BUILDER: 'lark' })).toBe('lark');
		expect(defaultWho(CLOUD)).toBe('tower-cloud');
		expect(defaultWho({})).toBe('tower-local');
	});
});

describe('card revision verbs (#1447)', () => {
	it('reads revising and settled with their one-line note', () => {
		const cmd = (...a: string[]) => parseArgs(['9', ...a], CLOUD, NOW).cmd;
		expect(cmd('revising', 'three', 'new', 'looks')).toEqual({
			kind: 'revising',
			note: 'three new looks'
		});
		expect(cmd('settled', '--note', 'A keeps what shipped')).toEqual({
			kind: 'settled',
			note: 'A keeps what shipped'
		});
		expect(() => cmd('revising')).toThrow(/one-line summary/);
	});
});

describe('cardProblem', () => {
	const hold = { kind: 'hold' as const, reason: 'waits on David', card: 3 };
	it('wants an open decision card for a hold', () => {
		expect(cardProblem(hold, { state: 'open', labels: ['decision'], pull: false })).toBeNull();
		expect(cardProblem(hold, { state: 'closed', labels: ['decision'], pull: false })).toMatch(
			/closed/
		);
		expect(cardProblem(hold, { state: 'open', labels: ['task'], pull: false })).toMatch(
			/not a decision/
		);
		expect(cardProblem(hold, null)).toMatch(/does not exist/);
	});
	it('lets a release wait on any open issue or PR', () => {
		expect(
			cardProblem({ kind: 'release', card: 3 }, { state: 'open', labels: [], pull: true })
		).toBeNull();
	});
});

describe('runStatus', () => {
	function fake(card?: { state: string; labels: { name: string }[] }) {
		const calls: string[] = [];
		const api: RestApi = async <T>(
			path: string,
			init: { method?: string; body?: unknown } = {}
		) => {
			const method = init.method ?? 'GET';
			calls.push(`${method} ${path}`);
			if (path.startsWith('/issues/9/comments') && method === 'GET') return [] as T;
			if (path === '/issues/3') {
				if (!card) throw new Error('404');
				return card as T;
			}
			return {} as T;
		};
		return { api, calls };
	}

	it('writes the status, then moves the labels', async () => {
		const f = fake({ state: 'open', labels: [{ name: 'decision' }] });
		const out = await runStatus(
			f.api,
			{ number: 9, dryRun: false, cmd: { kind: 'hold', reason: 'waits on David', card: 3 } },
			{ now: NOW }
		);
		expect(f.calls).toEqual([
			'GET /issues/9/comments?per_page=100&page=1',
			'GET /issues/3',
			'POST /issues/9/comments',
			'POST /labels',
			'POST /issues/9/labels',
			'DELETE /issues/9/labels/in-progress'
		]);
		expect(out[0]).toContain('**Held**');
	});

	it('refuses a hold whose card is not an open decision card', async () => {
		const f = fake({ state: 'open', labels: [{ name: 'task' }] });
		await expect(
			runStatus(
				f.api,
				{ number: 9, dryRun: false, cmd: { kind: 'hold', reason: 'waits on David', card: 3 } },
				{ now: NOW }
			)
		).rejects.toThrow(/not a decision card/);
		expect(f.calls.some((c) => c.startsWith('POST'))).toBe(false);
	});

	it('checks each ticket a hold waits on: it must exist and be open (#2016)', async () => {
		const reads: string[] = [];
		const api = (raw: Record<number, object>): RestApi =>
			(async <T>(path: string, init: { method?: string } = {}) => {
				const method = init.method ?? 'GET';
				reads.push(`${method} ${path}`);
				if (path.startsWith('/issues/9/comments') && method === 'GET') return [] as T;
				const m = /^\/issues\/(\d+)$/.exec(path);
				if (m && method === 'GET') {
					const r = raw[Number(m[1])];
					if (!r) throw new Error('404');
					return r as T;
				}
				return {} as T;
			}) as RestApi;
		const hold = { kind: 'hold' as const, reason: 'needs the boss rig', on: [1771] };
		const p = { number: 9, dryRun: false, cmd: hold };
		const out = await runStatus(api({ 1771: { state: 'open', labels: [] } }), p, { now: NOW });
		expect(reads).toContain('GET /issues/1771');
		expect(out[0]).toContain('after #1771');
		await expect(
			runStatus(api({ 1771: { state: 'closed', labels: [] } }), p, { now: NOW })
		).rejects.toThrow(/#1771 is closed/);
		await expect(runStatus(api({}), p, { now: NOW })).rejects.toThrow(/#1771 does not exist/);
	});

	it('writes nothing on a dry run', async () => {
		const f = fake();
		const out = await runStatus(
			f.api,
			{ number: 9, dryRun: true, cmd: { kind: 'unhold' } },
			{ now: NOW, footer: 'F' }
		);
		expect(f.calls).toEqual(['GET /issues/9/comments?per_page=100&page=1']);
		expect(parseStatus(out[0]!)?.state).toBe('open');
		expect(out[1]).toContain('dry run');
	});

	it('closes an open decision card it marks overtaken, and nothing else', async () => {
		const calls: string[] = [];
		const target = (n: number, raw: object) => {
			const api: RestApi = async <T>(
				path: string,
				init: { method?: string; body?: unknown } = {}
			) => {
				const method = init.method ?? 'GET';
				calls.push(
					`${method} ${path}${init.body && method === 'PATCH' ? ' ' + JSON.stringify(init.body) : ''}`
				);
				if (path.startsWith(`/issues/${n}/comments`) && method === 'GET') return [] as T;
				if (path === `/issues/${n}` && method === 'GET') return raw as T;
				return {} as T;
			};
			return runStatus(
				api,
				{ number: n, dryRun: false, cmd: { kind: 'overtaken', by: 1500 } },
				{ now: NOW }
			);
		};
		await target(1297, { state: 'open', labels: [{ name: 'decision' }] });
		expect(calls).toContain('PATCH /issues/1297 {"state":"closed","state_reason":"not_planned"}');
		calls.length = 0;
		await target(41, { state: 'open', labels: [], pull_request: {} });
		await target(42, { state: 'open', labels: [{ name: 'task' }] });
		await target(43, { state: 'closed', labels: [{ name: 'decision' }] });
		expect(calls.some((c) => c.startsWith('PATCH'))).toBe(false);
	});

	it('shows the status, or what the old tags say', async () => {
		const f = fake();
		expect((await runStatus(f.api, { number: 9, dryRun: false, cmd: null }, { now: NOW }))[0]).toBe(
			'#9: no status comment; old tags say open'
		);
		const api: RestApi = async <T>() =>
			[{ id: 1, user: { login: 'baldie' }, body: renderStatus({ state: 'open' }) }] as T;
		const out = await runStatus(api, { number: 9, dryRun: false, cmd: null }, { now: NOW });
		expect(out[0]).toContain('**Open**');
	});
});
