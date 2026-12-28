import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readGithub, render, type Plan } from './dispatch.ts';
import { renderStatus, type StatusRecord } from './status.ts';
import {
	loadCache,
	parseCache,
	saveCache,
	type RawComment,
	type TicketCache
} from './ticket-cache.ts';

const REPO = 'o/r';
const APP = 'robotech-runner[bot]';
const START = Date.parse('2026-12-28T12:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString().replace('.000Z', 'Z');

interface Ticket {
	number: number;
	title: string;
	body: string;
	user: { login: string };
	labels: { name: string }[];
	state: 'open' | 'closed';
	created_at: string;
	updated_at: string;
	closed_at: string | null;
	comments: number;
}

/** A GitHub with tickets, comments and events; every write moves `updated_at`, as the real one does. */
class FakeGithub {
	now = START;
	/** Paths read, without the query. */
	calls: string[] = [];
	/** While set, the lists give each ticket's `updated_at` from before the last write. */
	lagging = false;
	private nextId = 1;
	private readonly tickets = new Map<number, Ticket>();
	private readonly said = new Map<number, RawComment[]>();
	private readonly was = new Map<number, string>();

	add(number: number, labels: string[], state: 'open' | 'closed' = 'open'): void {
		const at = iso(this.now - 3_600_000);
		this.tickets.set(number, {
			number,
			title: `Ticket ${number}`,
			body: 'Do it.',
			user: { login: APP },
			labels: labels.map((name) => ({ name })),
			state,
			created_at: at,
			updated_at: at,
			closed_at: state === 'closed' ? at : null,
			comments: 0
		});
		this.said.set(number, []);
	}
	private touch(n: number): void {
		const t = this.tickets.get(n)!;
		this.was.set(n, t.updated_at);
		t.updated_at = iso(this.now);
	}
	comment(n: number, body: string): number {
		const id = this.nextId++;
		const at = iso(this.now);
		this.said
			.get(n)!
			.push({ id, user: { login: APP, id: 7 }, body, created_at: at, updated_at: at });
		this.tickets.get(n)!.comments++;
		this.touch(n);
		return id;
	}
	edit(n: number, id: number, body: string): void {
		const c = this.said.get(n)!.find((x) => x.id === id)!;
		c.body = body;
		c.updated_at = iso(this.now);
		this.touch(n);
	}
	label(n: number, name: string): void {
		this.tickets.get(n)!.labels.push({ name });
		this.touch(n);
	}
	/** Reads of a ticket's own comments or events. */
	ticketReads = (): string[] =>
		this.calls.filter((c) => /^\/issues\/\d+\/(comments|events)$/.test(c) && !c.includes('/43/'));

	send = (url: string): Promise<Response> => {
		const { pathname, searchParams: q } = new URL(url);
		const path = pathname.replace(`/repos/${REPO}`, '');
		this.calls.push(path);
		const answer = (body: unknown, status = 200) =>
			Promise.resolve(
				new Response(JSON.stringify(body), {
					status,
					headers: { date: new Date(this.now).toUTCString() }
				})
			);
		if (path === '/issues') {
			const rows = [...this.tickets.values()]
				.filter((t) => t.state === q.get('state'))
				.filter((t) => !q.get('labels') || t.labels.some((l) => l.name === q.get('labels')))
				.map((t) => ({
					...t,
					updated_at: (this.lagging && this.was.get(t.number)) || t.updated_at
				}));
			return answer(rows);
		}
		if (path === '/issues/comments') {
			const since = Date.parse(q.get('since')!);
			return answer(
				[...this.said].flatMap(([n, cs]) =>
					cs
						.filter((c) => Date.parse(c.updated_at!) >= since)
						.map((c) => ({ ...c, issue_url: `https://api.github.com/repos/${REPO}/issues/${n}` }))
				)
			);
		}
		const m = /^\/issues\/(\d+)\/(comments|events)$/.exec(path);
		if (m) return answer(m[2] === 'events' ? [{ event: 'closed' }] : (this.said.get(+m[1]!) ?? []));
		if (path.startsWith('/pulls')) return answer([]);
		return answer({}, 404);
	};
}

const status = (state: StatusRecord['state'], run: string) =>
	renderStatus({
		state,
		who: 'tower-cloud',
		run,
		since: iso(START),
		until: iso(START + 6 * 3_600_000),
		updated: iso(START)
	} as StatusRecord);

describe('dispatch remembers unchanged tickets (#3488)', () => {
	let hub: FakeGithub;
	let dir: string;
	let file: string;
	let note: number;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'dispatch-cache-'));
		file = join(dir, 'cache.json');
		hub = new FakeGithub();
		for (const n of [1, 2, 3]) hub.add(n, ['task']);
		hub.add(9, ['idea', 'decided:a'], 'closed');
		note = hub.comment(1, status('released', 'cb-1'));
		hub.comment(2, 'a note');
		hub.comment(9, 'an idea');
		hub.now += 10 * 60_000;
	});
	afterEach(() => rmSync(dir, { recursive: true }));

	const dispatch = async (cached = true): Promise<Plan> => {
		hub.calls = [];
		return readGithub(
			REPO,
			't',
			new Date(hub.now),
			hub.send,
			cached
				? { cache: loadCache(file, REPO), keep: (c: TicketCache) => saveCache(file, c) }
				: undefined
		);
	};
	/** The cached plan, after checking that an uncached run prints the same one. */
	const same = async (): Promise<Plan> => {
		const cached = await dispatch();
		const calls = hub.calls;
		const plain = await dispatch(false);
		expect(cached).toEqual(plain);
		expect(render(cached)).toBe(render(plain));
		hub.calls = calls;
		return cached;
	};
	const nums = (xs: { number: number }[]) => xs.map((x) => x.number);

	it('reads every ticket with comments when there is no cache, and none with a count of 0', async () => {
		await same();
		expect(hub.ticketReads().sort()).toEqual([
			'/issues/1/comments',
			'/issues/2/comments',
			'/issues/9/comments',
			'/issues/9/events'
		]);
		expect(hub.calls).not.toContain('/issues/comments');
	});

	it('does not read an unchanged ticket again', async () => {
		await dispatch();
		hub.now += 10 * 60_000;
		expect(nums((await same()).next)).toEqual([1, 2, 3]);
		expect(hub.ticketReads()).toEqual([]);
	});

	it('picks up a new comment, on a ticket that had some or none', async () => {
		await dispatch();
		hub.now += 10 * 60_000;
		hub.comment(2, status('claimed', 'cb-2'));
		hub.comment(3, status('claimed', 'cb-3'));
		expect(nums((await same()).next)).toEqual([1]);
		expect(hub.ticketReads()).toEqual(['/issues/2/comments', '/issues/3/comments']);
	});

	it('picks up a status comment edited in place', async () => {
		await dispatch();
		hub.now += 10 * 60_000;
		hub.edit(1, note, status('claimed', 'cb-1b'));
		expect(nums((await same()).next)).toEqual([2, 3]);
		expect(hub.ticketReads()).toEqual(['/issues/1/comments']);
	});

	it('picks up that edit from the feed while the ticket list still lags', async () => {
		await dispatch();
		hub.now += 10 * 60_000;
		hub.edit(1, note, status('claimed', 'cb-1b'));
		hub.lagging = true;
		expect(nums((await same()).next)).toEqual([2, 3]);
		hub.lagging = false;
		hub.now += 10 * 60_000;
		expect(nums((await same()).next)).toEqual([2, 3]);
	});

	it('picks up a label change', async () => {
		await dispatch();
		hub.now += 10 * 60_000;
		hub.label(2, 'held');
		expect(nums((await same()).next)).toEqual([1, 3]);
	});

	it('does not keep a ticket that changed within the last minute', async () => {
		hub.edit(1, note, status('released', 'cb-1b'));
		await dispatch();
		// The same second: the ticket's `updated_at` and the comment's do not move.
		hub.edit(1, note, status('claimed', 'cb-1c'));
		expect(nums((await same()).next)).toEqual([2, 3]);
	});

	it.each([
		['cut short', (text: string) => text.slice(0, -20)],
		['empty', () => ''],
		['another version', (text: string) => text.replace('"version":1', '"version":0')],
		['another repo', (text: string) => text.replace(REPO, 'x/y')],
		['a comment of the wrong shape', (text: string) => text.replace(/"body":"[^"]*"/, '"body":4')]
	])('throws away a broken cache and writes a good one: %s', async (_, spoil) => {
		await dispatch();
		const good = readFileSync(file, 'utf8');
		expect(parseCache(good, REPO)).not.toBeNull();
		writeFileSync(file, spoil(good));
		expect(loadCache(file, REPO)).toBeNull();
		await same();
		expect(hub.ticketReads()).toHaveLength(4);
		expect(readFileSync(file, 'utf8')).toBe(good);
	});

	it('drops the whole cache when the feed is too long to trust', async () => {
		await dispatch();
		hub.now += 10 * 60_000;
		for (let k = 0; k < 1000; k++) hub.comment(3, 'x');
		await dispatch();
		expect(hub.ticketReads()).toContain('/issues/1/comments');
	});
});
