// The high-score board on the page (#1589, Slice 3, written first): the menu's
// rows, the fetch and the post, and this device's own lines.
import { describe, expect, it, vi } from 'vitest';
import type { BoardEntry, BoardView, ScorePost } from '../../core/score/board';
import {
	boardRows,
	fetchBoard,
	mineIds,
	pickScoresUrl,
	postScore,
	rememberMine,
	type Fetch
} from './hiscores';

const line = (id: string, score: number, over: Partial<BoardEntry> = {}): BoardEntry => ({
	id,
	name: 'Max',
	score,
	kills: 12,
	ms: 185_000,
	wave: 4,
	date: '2026-12-18T09:00:00.000Z',
	build: '#2067',
	...over
});

const view: BoardView = {
	top: [line('a', 12_034), line('b', 9_000, { name: 'Lisa' })],
	floor: null
};

const answer = (status: number, body: unknown): Response =>
	new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

function fake(reply: (url: string, init?: RequestInit) => Response | Promise<Response>) {
	const calls: { url: string; init?: RequestInit }[] = [];
	const f: Fetch = async (url, init) => {
		calls.push({ url, ...(init && { init }) });
		return reply(url, init);
	};
	return { f, calls };
}

describe("the menu's High scores rows (#1589)", () => {
	it('ranks from 1, shows the score with commas and the run, and marks this device own lines', () => {
		const rows = boardRows(view, new Set(['b']));
		expect(rows).toEqual([
			{ rank: 1, name: 'Max', score: '12,034', detail: '12 down · 3:05 · wave 4', mine: false },
			{ rank: 2, name: 'Lisa', score: '9,000', detail: '12 down · 3:05 · wave 4', mine: true }
		]);
	});

	it('marks only the best of this device own lines', () => {
		const rows = boardRows({ top: [line('a', 9), line('b', 8)], floor: null }, new Set(['a', 'b']));
		expect(rows.map((r) => r.mine)).toEqual([true, false]);
	});
});

describe('the board from the relay (#1589)', () => {
	it('reads the board, with no cache', async () => {
		const { f, calls } = fake(() => answer(200, view));
		expect(await fetchBoard('http://localhost:4188/scores', f)).toEqual(view);
		expect(calls[0]!.url).toBe('http://localhost:4188/scores');
		expect(calls[0]!.init?.cache).toBe('no-store');
	});

	it('is null when the relay is down, refuses, or answers something that is not a board', async () => {
		for (const reply of [
			() => Promise.reject(new TypeError('Failed to fetch')),
			() => answer(500, 'oops'),
			() => answer(403, 'origin not allowed'),
			() => answer(200, '{nope'),
			() => answer(200, { top: 'x', floor: null }),
			() => answer(200, { top: [{ id: 1 }], floor: null })
		])
			expect(await fetchBoard('u', fake(reply).f)).toBeNull();
	});
	it('times out and aborts when the relay is slow to wake (#2088)', async () => {
		vi.useFakeTimers();
		try {
			let aborted = false;
			const { f } = fake(
				(_url, init) =>
					new Promise<Response>(() => {
						init?.signal?.addEventListener('abort', () => {
							aborted = true;
						});
					})
			);
			const pending = fetchBoard('u', f, 2_000);
			await vi.advanceTimersByTimeAsync(2_000);
			expect(await pending).toBeNull();
			expect(aborted).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});

	it('returns the board when it answers before the timeout (#2088)', async () => {
		const { f } = fake(() => answer(200, view));
		expect(await fetchBoard('u', f, 2_000)).toEqual(view);
	});
});

describe('the post at a run end (#1589)', () => {
	const post: ScorePost = {
		name: 'Max',
		kills: 7,
		worth: 42,
		ms: 180_000,
		wave: 3,
		build: '#2067'
	};

	it('posts the run as JSON and reads its line and rank back', async () => {
		const { f, calls } = fake(() => answer(201, { id: 'n1', rank: 3, view }));
		expect(await postScore('u', post, f)).toEqual({ id: 'n1', rank: 3, view });
		expect(calls[0]!.init?.method).toBe('POST');
		expect(JSON.parse(String(calls[0]!.init?.body))).toEqual(post);
	});

	it('reads a 429 as throttled (#2088)', async () => {
		expect(await postScore('u', post, fake(() => answer(429, 'slow down')).f)).toEqual({
			throttled: true
		});
	});

	it("reads a refusal's reason, and is null when the relay can't be reached or says anything else", async () => {
		expect(await postScore('u', post, fake(() => answer(400, { refused: 'vulgar' })).f)).toEqual({
			refused: 'vulgar'
		});
		for (const reply of [
			() => Promise.reject(new TypeError('Failed to fetch')),
			() => answer(400, { refused: 'nonsense' }),
			() => answer(201, '{nope')
		])
			expect(await postScore('u', post, fake(reply).f)).toBeNull();
	});
});

describe("this device's own lines (#1589)", () => {
	it('remembers the ids it posted, newest kept, and reads none from no storage or junk', () => {
		const kept = new Map<string, string>();
		const store = {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v)
		};
		expect(mineIds(store)).toEqual(new Set());
		rememberMine(store, 'a');
		rememberMine(store, 'b');
		expect(mineIds(store)).toEqual(new Set(['a', 'b']));
		for (let i = 0; i < 200; i++) rememberMine(store, `x${i}`);
		expect(mineIds(store).size).toBe(100);
		expect(mineIds(store).has('x199')).toBe(true);
		expect(mineIds(null)).toEqual(new Set());
		kept.set('robotech.hiscore.mine', '{junk');
		expect(mineIds(store)).toEqual(new Set());
		expect(() => rememberMine(null, 'z')).not.toThrow();
	});
});

describe('where the page finds the board (#1589)', () => {
	it("asks for Earth's own list there, and nowhere when the board is off (#2906)", () => {
		const relay = 'wss://relay.example';
		expect(pickScoresUrl('', relay, 'earth')).toBe('https://relay.example/scores/earth');
		expect(pickScoresUrl('?scores=http://localhost:4188/scores', relay, 'earth')).toBe(
			'http://localhost:4188/scores/earth'
		);
		expect(pickScoresUrl('?scores=off', relay, 'earth')).toBeNull();
	});

	it("is the relay's /scores; ?scores=off turns it off and ?scores=<http url> points it elsewhere", () => {
		const relay = 'wss://robotech-relay-820747493571.us-central1.run.app';
		expect(pickScoresUrl('', relay)).toBe(
			'https://robotech-relay-820747493571.us-central1.run.app/scores'
		);
		expect(pickScoresUrl('?scores=off', relay)).toBeNull();
		expect(pickScoresUrl('?scores=http://localhost:4188/scores', relay)).toBe(
			'http://localhost:4188/scores'
		);
		expect(pickScoresUrl('?scores=javascript:alert(1)', relay)).toBe(
			'https://robotech-relay-820747493571.us-central1.run.app/scores'
		);
	});
});
