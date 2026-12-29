// A claim or follow-up never overwrites another run's live lease (#3673).
import { describe, expect, it } from 'vitest';
import { parseArgs, runStatus } from './status-cli.ts';
import { applyCommand, renderStatus, type Command, type RestApi } from './status.ts';

const NOW = new Date('2026-12-28T23:00:00Z');
const HOUR = 3_600_000;
const at = (h: number) => new Date(NOW.getTime() + h * HOUR).toISOString();
const claim = (run: string, hours = 6, extra: Partial<Command> = {}): Command =>
	({
		kind: 'claim',
		who: `who-${run}`,
		run,
		until: at(hours),
		...extra
	}) as Command;

/** An in-memory ticket 9. `afterWrite` runs once after our write lands: a rival's claim. */
function ticket(initial: Command[], afterWrite?: (set: (c: Command) => void) => void) {
	let body: string | null = null;
	let record = null as ReturnType<typeof applyCommand> | null;
	const set = (cmd: Command) => {
		record = applyCommand(record, cmd, NOW);
		body = renderStatus(record);
	};
	for (const c of initial) set(c);
	let fired = false;
	const writes: string[] = [];
	const api: RestApi = async <T>(path: string, init: { method?: string; body?: unknown } = {}) => {
		const method = init.method ?? 'GET';
		if (path.startsWith('/issues/9/comments') && method === 'GET') {
			return (body === null ? [] : [{ id: 1, user: { login: 'baldie' }, body }]) as T;
		}
		if (
			path === '/issues/1/comments' ||
			path === '/issues/comments/1' ||
			path === '/issues/9/comments'
		) {
			writes.push(`${method} ${path}`);
			body = (init.body as { body: string }).body;
			if (!fired && afterWrite) {
				fired = true;
				afterWrite(set);
			}
		}
		return {} as T;
	};
	return { api, writes };
}
const run = (api: RestApi, cmd: Command) =>
	runStatus(api, { number: 9, dryRun: false, cmd }, { now: NOW });

describe('claim against a live lease (#3673)', () => {
	it('refuses another run, naming the owner, run and end time, and writes nothing', async () => {
		const t = ticket([claim('agy-1')]);
		await expect(run(t.api, claim('tower-2'))).rejects.toThrow(/who-agy-1.*agy-1.*2026-12-29/);
		expect(t.writes).toEqual([]);
	});
	it('refuses a follow-up over another run, too', async () => {
		const t = ticket([{ kind: 'follow-up', who: 'rv', run: 'rv-9', until: at(2) }]);
		await expect(
			run(t.api, { kind: 'follow-up', who: 'x', run: 'rv-other', until: at(3) })
		).rejects.toThrow(/rv-9/);
		expect(t.writes).toEqual([]);
	});
	it('lets the same run renew', async () => {
		const t = ticket([claim('a', 1)]);
		const out = await run(t.api, claim('a', 6));
		expect(out.join('\n')).toContain('a');
		expect(t.writes.length).toBe(1);
	});
	it('claims over a lease that ended', async () => {
		const t = ticket([claim('old', -1)]);
		await run(t.api, claim('new'));
		expect(t.writes.length).toBe(1);
	});
	it('claims after a release', async () => {
		const t = ticket([claim('old'), { kind: 'release' }]);
		await run(t.api, claim('new'));
		expect(t.writes.length).toBe(1);
	});
	it('fails when a rival claim lands between the write and the re-read', async () => {
		const t = ticket([], (set) => set(claim('rival')));
		await expect(run(t.api, claim('mine'))).rejects.toThrow(/rival/);
	});
	it('takes over a live claim only when told to', async () => {
		const t = ticket([claim('agy-1')]);
		await run(t.api, claim('tower-2', 6, { takeOver: true }));
		expect(t.writes.length).toBe(1);
	});
	it('reads --take-over from the command line', () => {
		const p = parseArgs(['9', 'claim', '--run', 'r', '--take-over'], {}, NOW);
		expect(p.cmd).toMatchObject({ kind: 'claim', takeOver: true });
		expect(parseArgs(['9', 'claim', '--run', 'r'], {}, NOW).cmd).not.toHaveProperty('takeOver');
	});
});
