// Sending a session (#3864): offline, refused, a full store or a closed tab,
// play carries on, nothing is said, and what could not go waits in small amounts.
import { describe, expect, it, vi } from 'vitest';
import { isPart, TIMINGS } from '../core/timings/part';
import { part } from '../core/timings/part.fixture';
import { TIMINGS_QUEUE_KEY, TIMINGS_SENT_KEY, type TimingsStore } from '../core/timings/switch';
import { createTimingsQueue, QUEUE } from './timingsQueue';

function memory(most = Infinity) {
	const kept = new Map<string, string>();
	const store: TimingsStore = {
		getItem: (k) => kept.get(k) ?? null,
		setItem(k, v) {
			if (v.length > most) throw new DOMException('full', 'QuotaExceededError');
			kept.set(k, v);
		},
		removeItem: (k) => void kept.delete(k)
	};
	return { store, kept };
}
const url = 'https://relay.example/timings';
const nth = (n: number) => part({ part: n });

function setup(status: number | (() => Promise<{ status: number }>), store = memory()) {
	const fetch = vi.fn<(url: string, init: RequestInit) => Promise<{ status: number }>>(() =>
		typeof status === 'number' ? Promise.resolve({ status }) : status()
	);
	const wait = vi.fn(() => Promise.resolve());
	const make = () => createTimingsQueue({ store: store.store, url, fetch, wait });
	const sent = () =>
		fetch.mock.calls.map(([, init]) => JSON.parse(init.body as string) as { part: number });
	return { fetch, wait, make, sent, kept: store.kept };
}

describe('sending a session (#3864)', () => {
	it('sends what waits, oldest first, spaced for the relay, and notes the day', async () => {
		const s = setup(201);
		const q = s.make();
		q.keep(nth(0));
		q.keep(nth(1));
		await q.send();
		expect(s.sent().map((p) => p.part)).toEqual([0, 1]);
		expect(s.sent().every(isPart)).toBe(true);
		expect(s.wait).toHaveBeenCalledWith(QUEUE.gapMs);
		expect(q.waiting).toBe(0);
		expect(s.kept.get(TIMINGS_SENT_KEY)).toBe('2026-12-30');
	});

	it('goes as a plain request that outlives the page: no preflight, no cookie', async () => {
		const s = setup(201);
		const q = s.make();
		q.keep(nth(0));
		await q.send();
		const init = s.fetch.mock.calls[0]?.[1];
		expect(init).toMatchObject({ method: 'POST', keepalive: true, credentials: 'omit' });
		expect(init?.headers).toBeUndefined();
	});

	it('a tab closed without warning: the last copy kept is sent on the next visit', async () => {
		const s = setup(201);
		const q = s.make();
		q.keep(nth(0));
		const grown = part({ stretches: [part().stretches[0]!, part().stretches[0]!] });
		q.keep(grown);
		// No send: the tab is gone.
		const next = s.make();
		expect(next.waiting).toBe(1);
		await next.send();
		expect(s.sent()).toEqual([JSON.parse(JSON.stringify(grown))]);
	});

	it('leaves the part still growing where it is', async () => {
		const s = setup(201);
		const q = s.make();
		q.keep(nth(0));
		q.keep(nth(1));
		await q.send(() => nth(1));
		expect(s.sent().map((p) => p.part)).toEqual([0]);
		expect(q.waiting).toBe(1);
	});

	it('a part first kept while a send is under way is left to grow, not sent half made', async () => {
		let answer: (said: { status: number }) => void = () => {};
		const s = setup(() => new Promise((done) => (answer = done)));
		const q = s.make();
		const growing: { part?: ReturnType<typeof nth> } = {};
		q.keep(nth(0));
		const sending = q.send(() => growing.part);
		// The relay is slow to wake, and the first stretch of this visit closes meanwhile.
		growing.part = nth(1);
		q.keep(growing.part);
		answer({ status: 201 });
		await new Promise((done) => setTimeout(done, 5));
		answer({ status: 201 });
		await sending;
		expect(s.sent().map((p) => p.part)).toEqual([0]);
		expect(q.waiting).toBe(1);
	});

	it('offline, busy or an older relay: it waits, a few parts at most, and nothing is thrown', async () => {
		for (const status of [429, 503, 404, () => Promise.reject(new TypeError('offline'))]) {
			const s = setup(status);
			const q = s.make();
			for (let n = 0; n < QUEUE.parts + 3; n++) q.keep(nth(n));
			await expect(q.send()).resolves.toBeUndefined();
			expect(s.fetch).toHaveBeenCalledOnce();
			expect(q.waiting).toBe(QUEUE.parts);
			expect(s.kept.get(TIMINGS_QUEUE_KEY)!.length).toBeLessThan(QUEUE.parts * TIMINGS.bytes * 1.3);
			expect(s.kept.has(TIMINGS_SENT_KEY)).toBe(false);
		}
	});

	it('a part the relay will never take is dropped, and the next one still goes', async () => {
		let n = 0;
		const s = setup(() => Promise.resolve({ status: n++ ? 200 : 400 }));
		const q = s.make();
		q.keep(nth(0));
		q.keep(nth(1));
		await q.send();
		expect(s.sent().map((p) => p.part)).toEqual([0, 1]);
		expect(q.waiting).toBe(0);
	});

	it("a relay from before the chip's speed refuses it: the part goes again without it, and nothing else is lost (#4561)", async () => {
		// The relay deploys a few minutes after the page (#2602), and holds a part to its own list.
		const older = (init: RequestInit) => ((init.body as string).includes('"chip":0.') ? 400 : 201);
		const s = setup(201);
		s.fetch.mockImplementation((_, init) => Promise.resolve({ status: older(init) }));
		const q = s.make();
		const plain = nth(0);
		const bare = plain.stretches[0]!;
		q.keep({ ...plain, stretches: [Object.assign({ ...bare }, { chip: 0.31 }), bare] });
		await q.send();
		expect(s.sent()).toHaveLength(2);
		expect(s.sent()[1]).toEqual(JSON.parse(JSON.stringify({ ...plain, stretches: [bare, bare] })));
		expect(s.wait).toHaveBeenCalledOnce();
		expect(q.waiting).toBe(0);
		expect(s.kept.get(TIMINGS_SENT_KEY)).toBe('2026-12-30');
	});

	it('refused without the chip too, it is dropped: nothing is asked for ever (#4561)', async () => {
		for (const status of [400, 413]) {
			const s = setup(status);
			const q = s.make();
			q.keep(part({ stretches: [Object.assign({ ...part().stretches[0]! }, { chip: 0.31 })] }));
			await q.send();
			expect(s.fetch).toHaveBeenCalledTimes(2);
			expect(q.waiting).toBe(0);
		}
	});

	it('a full, blocked or broken store on the device loses the part and nothing else', async () => {
		const full = setup(201, memory(10));
		const q = full.make();
		expect(() => q.keep(nth(0))).not.toThrow();
		// Still held for this visit, so it can go now.
		await q.send();
		expect(full.sent()).toHaveLength(1);
		const none = createTimingsQueue({ store: null, url, fetch: full.fetch });
		expect(() => none.keep(nth(0))).not.toThrow();
		const broken = memory();
		broken.kept.set(TIMINGS_QUEUE_KEY, '[{"name":"Rick"}, 3');
		expect(setup(201, broken).make().waiting).toBe(0);
		broken.kept.set(TIMINGS_QUEUE_KEY, '[{"name":"Rick"}]');
		expect(setup(201, broken).make().waiting).toBe(0);
	});

	it('stopped, it drops what waits and calls off what is on its way', async () => {
		const s = setup(() => new Promise(() => {}));
		const q = s.make();
		q.keep(nth(0));
		void q.send();
		const signal = s.fetch.mock.calls[0]?.[1].signal;
		expect(signal?.aborted).toBe(false);
		q.stop();
		expect(signal?.aborted).toBe(true);
		expect(q.waiting).toBe(0);
		q.keep(nth(1));
		expect(s.kept.has(TIMINGS_QUEUE_KEY)).toBe(false);
	});
});
