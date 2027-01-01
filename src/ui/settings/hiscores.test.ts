// The high-score board on the page (#1589, Slice 3, written first): the menu's
// rows, the fetch and the post, and this device's own lines.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BoardEntry, BoardView, ScorePost } from '../../core/score/board';
import {
	BEST_SPEED_KEY,
	bestSpeedMs,
	boardRows,
	fetchBoard,
	mineIds,
	mountHiscores,
	pickScoresUrl,
	postScore,
	recordBestSpeed,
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

afterEach(() => vi.unstubAllGlobals());

describe('Fastest runs in the menu (#3750)', () => {
	it('formats fastest runs rows as minutes, seconds and tenths and picks /scores/speed (#3750)', () => {
		const relay = 'wss://relay.example';
		expect(pickScoresUrl('', relay, 'speed')).toBe('https://relay.example/scores/speed');
		expect(pickScoresUrl('?scores=http://localhost:4188/scores', relay, 'speed')).toBe(
			'http://localhost:4188/scores/speed'
		);
		expect(pickScoresUrl('?scores=off', relay, 'speed')).toBeNull();

		const speedView: BoardView = {
			top: [
				line('s1', 14_200, { name: 'Rick', ms: 214_580, kills: 20, wave: 3 }),
				line('s2', 13_800, { name: 'Max', ms: 245_000, kills: 20, wave: 3 })
			],
			floor: null
		};
		const rows = boardRows(speedView, new Set(['s2']), 'speed');
		expect(rows).toEqual([
			{ rank: 1, name: 'Rick', score: '3:34.5', detail: 'Score 14,200', mine: false },
			{ rank: 2, name: 'Max', score: '4:05.0', detail: 'Score 13,800', mine: true }
		]);
	});

	it('keeps a best time for each kind of run, and never writes over the three-wave one (#4358)', () => {
		const kept = new Map([['robotech.speed.best', '214500']]);
		const store = {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v)
		};
		expect(bestSpeedMs(store, 'speed')).toBe(214_500);
		expect(bestSpeedMs(store)).toBeNull();
		expect(recordBestSpeed(store, 1_650_000)).toEqual({ best: 1_650_000, isNew: true });
		expect(bestSpeedMs(store)).toBe(1_650_000);
		expect(bestSpeedMs(store, 'speed')).toBe(214_500);
		const rows = boardRows(
			{ top: [line('s1', 14_200, { name: 'Rick', ms: 1_650_500, wave: 8 })], floor: null },
			new Set(),
			'speed8'
		);
		expect(rows[0]).toMatchObject({ score: '27:30.5', detail: 'Score 14,200' });
	});

	it('stores and updates this device best speedrun time locally, ignoring corrupt or blocked storage (#3750)', () => {
		const kept = new Map<string, string>();
		const store = {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v)
		};
		expect(bestSpeedMs(store)).toBeNull();
		expect(recordBestSpeed(store, 240_500)).toEqual({ best: 240_500, isNew: true });
		expect(bestSpeedMs(store)).toBe(240_500);
		expect(recordBestSpeed(store, 260_000)).toEqual({ best: 240_500, isNew: false });
		expect(recordBestSpeed(store, 198_400)).toEqual({ best: 198_400, isNew: true });
		expect(bestSpeedMs(store)).toBe(198_400);

		kept.set(BEST_SPEED_KEY, 'not-a-number');
		expect(bestSpeedMs(store)).toBeNull();
		expect(bestSpeedMs(null)).toBeNull();
	});

	it('switches between City Section 2, Earth, and both kinds of Fastest runs in the menu and shows each one’s device best even offline (#3750, #4358)', async () => {
		type Listener = (e: Record<string, unknown>) => void;
		class FakeNode {
			id = '';
			className = '';
			textContent = '';
			hidden = false;
			readonly dataset: Record<string, string> = {};
			readonly attrs = new Map<string, string>();
			readonly children: FakeNode[] = [];
			readonly listeners = new Map<string, Listener[]>();
			setAttribute(k: string, v: string) {
				this.attrs.set(k, v);
			}
			getAttribute(k: string) {
				return this.attrs.get(k) ?? null;
			}
			addEventListener(type: string, fn: Listener) {
				const l = this.listeners.get(type) ?? [];
				l.push(fn);
				this.listeners.set(type, l);
			}
			fire(type: string, ev: Record<string, unknown> = {}) {
				for (const fn of this.listeners.get(type) ?? []) fn({ preventDefault() {}, ...ev });
			}
			append(...els: (FakeNode | string)[]) {
				for (const el of els) if (typeof el !== 'string') this.children.push(el);
			}
			replaceChildren(...els: (FakeNode | string)[]) {
				this.children.splice(0, this.children.length);
				this.append(...els);
			}
			focus() {}
			querySelector(sel: string): FakeNode | null {
				return this.querySelectorAll(sel)[0] ?? null;
			}
			querySelectorAll(sel: string): FakeNode[] {
				const match = (n: FakeNode) =>
					sel.startsWith('#')
						? n.id === sel.slice(1)
						: sel === '[data-board]'
							? 'board' in n.dataset
							: false;
				return this.children.flatMap((c) => [...(match(c) ? [c] : []), ...c.querySelectorAll(sel)]);
			}
		}

		const dialog = new FakeNode();
		const showBtn = new FakeNode();
		showBtn.id = 'hiscores-show';
		const boardEl = new FakeNode();
		boardEl.id = 'hiscores-board';
		const tabsEl = new FakeNode();
		tabsEl.id = 'hiscores-tabs';
		const makeTab = (board: string, label: string) => {
			const b = new FakeNode();
			b.dataset['board'] = board;
			b.textContent = label;
			return b;
		};
		const cityTab = makeTab('city', 'City Section 2');
		const earthTab = makeTab('earth', 'Earth');
		const speedTab = makeTab('speed8', 'Fastest runs');
		const threeTab = makeTab('speed', 'Fastest, 3 waves');
		tabsEl.append(cityTab, earthTab, speedTab, threeTab);
		const bestEl = new FakeNode();
		bestEl.id = 'hiscores-best';
		const statusEl = new FakeNode();
		statusEl.id = 'hiscores-status';
		const listEl = new FakeNode();
		listEl.id = 'hiscores-list';
		boardEl.append(tabsEl, bestEl, statusEl, listEl);
		dialog.append(showBtn, boardEl);

		const stored = new Map<string, string>([
			[BEST_SPEED_KEY, '1650000'],
			['robotech.speed.best', '214500']
		]);
		vi.stubGlobal('document', { createElement: () => new FakeNode() });
		vi.stubGlobal('window', {
			localStorage: {
				getItem: (k: string) => stored.get(k) ?? null,
				setItem: (k: string, v: string) => void stored.set(k, v)
			}
		});

		const { f, calls } = fake((url) => {
			if (/\/speed8?$/.test(url)) return Promise.reject(new TypeError('offline'));
			if (url.endsWith('/earth'))
				return answer(200, { top: [line('e1', 5000, { name: 'Scott' })], floor: null });
			return answer(200, view);
		});

		mountHiscores(
			dialog as unknown as HTMLElement,
			{
				urls: {
					city: 'http://localhost:4188/scores',
					earth: 'http://localhost:4188/scores/earth',
					speed: 'http://localhost:4188/scores/speed',
					speed8: 'http://localhost:4188/scores/speed8'
				},
				initial: 'city'
			},
			f
		);

		showBtn.fire('click');
		await new Promise((r) => setTimeout(r, 0));
		expect(calls.at(-1)?.url).toBe('http://localhost:4188/scores');
		expect(bestEl.hidden).toBe(true);

		earthTab.fire('click');
		await new Promise((r) => setTimeout(r, 0));
		expect(calls.at(-1)?.url).toBe('http://localhost:4188/scores/earth');
		expect(earthTab.getAttribute('aria-selected')).toBe('true');

		speedTab.fire('click');
		await new Promise((r) => setTimeout(r, 0));
		expect(calls.at(-1)?.url).toBe('http://localhost:4188/scores/speed8');
		expect(speedTab.getAttribute('aria-selected')).toBe('true');
		// Even when the relay is offline, the device's own best time is shown.
		expect(bestEl.hidden).toBe(false);
		expect(bestEl.textContent).toContain('27:30.0');
		expect(statusEl.textContent).toContain("can't be reached");

		threeTab.fire('click');
		await new Promise((r) => setTimeout(r, 0));
		expect(calls.at(-1)?.url).toBe('http://localhost:4188/scores/speed');
		expect(bestEl.textContent).toContain('3:34.5');
	});
});
