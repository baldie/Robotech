// Whose sessions are recorded (#3864): David's unlocked devices, on the live
// game, and nobody else's: a friend's device never even fetches the recorder.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { LIVE_ORIGINS } from './part';
import {
	createTimingsSwitch,
	TIMINGS_KEY,
	TIMINGS_QUEUE_KEY,
	TIMINGS_SENT_KEY,
	timingsMode,
	type TimingsRecorder,
	type TimingsStore,
	type TimingsWhere
} from './switch';

function memory(from: Record<string, string> = {}) {
	const kept = new Map(Object.entries(from));
	const store: TimingsStore = {
		getItem: (k) => kept.get(k) ?? null,
		setItem: (k, v) => void kept.set(k, v),
		removeItem: (k) => void kept.delete(k)
	};
	return { store, kept };
}
const refusing: TimingsStore = {
	getItem() {
		throw new Error('blocked');
	},
	setItem() {
		throw new Error('blocked');
	},
	removeItem() {
		throw new Error('blocked');
	}
};

const where = (over: Partial<TimingsWhere> = {}): TimingsWhere => ({
	unlocked: true,
	store: memory().store,
	origin: LIVE_ORIGINS[0]!,
	automated: false,
	search: '',
	...over
});
const recorder = () =>
	({
		idle: false,
		covered: false,
		frame: vi.fn(),
		step: vi.fn(),
		fell: vi.fn(),
		stop: vi.fn()
	}) satisfies TimingsRecorder;
const settled = () => new Promise((done) => setTimeout(done, 0));

describe('whose sessions are recorded (#3864)', () => {
	it("is on by itself on David's device on the live game, and on no other device or page", () => {
		expect(timingsMode(where())).toBe('send');
		expect(timingsMode(where({ store: refusing }))).toBe('send');
		expect(timingsMode(where({ unlocked: false }))).toBe('off');
		expect(timingsMode(where({ automated: true }))).toBe('off');
		for (const origin of [
			'http://localhost:4173',
			'http://192.168.1.20:4180',
			'https://robotech-git-x-david-baldie-s-projects.vercel.app'
		])
			expect(timingsMode(where({ origin })), origin).toBe('off');
	});

	it('records without sending for a tool that asks, on an unlocked device only', () => {
		const tool = { search: '?timings=dry', origin: 'http://localhost:4173', automated: true };
		expect(timingsMode(where(tool))).toBe('dry');
		expect(timingsMode(where({ ...tool, unlocked: false }))).toBe('off');
		expect(timingsMode(where({ search: '?timings=off' }))).toBe('off');
	});

	it('never loads the recorder on a locked device, whatever is stored or tapped', async () => {
		const load = vi.fn(() => Promise.resolve(recorder()));
		const { store } = memory({ [TIMINGS_KEY]: '1' });
		const locked = createTimingsSwitch(where({ unlocked: false, store }), load);
		locked.set(true);
		await settled();
		expect(load).not.toHaveBeenCalled();
		expect(locked.live).toBeNull();
		const his = createTimingsSwitch(where({ store }), load);
		await settled();
		expect(load).toHaveBeenCalledOnce();
		expect(his.live).not.toBeNull();
	});

	it('is a chunk of its own: main.ts and the menu reach it by import() alone', () => {
		const root = join(import.meta.dirname, '..', '..');
		const main = readFileSync(join(root, 'main.ts'), 'utf8');
		expect(main).toMatch(/import\('\.\/ui\/timings'\)/);
		for (const file of ['main.ts', 'ui/settings/menu.ts'])
			expect(readFileSync(join(root, file), 'utf8'), file).not.toMatch(
				/from '[^']*(ui\/timings|timingsQueue|timingsRecorder)'/
			);
	});
});

describe('the switch (#3864)', () => {
	it('off stops it at once, drops what was unsent and holds for the next visit', async () => {
		const { store, kept } = memory({ [TIMINGS_QUEUE_KEY]: '["x"]' });
		const live = recorder();
		const s = createTimingsSwitch(where({ store }), () => Promise.resolve(live));
		await settled();
		expect(s.row().on).toBe(true);
		s.set(false);
		expect(live.stop).toHaveBeenCalledOnce();
		expect(s.live).toBeNull();
		expect(kept.has(TIMINGS_QUEUE_KEY)).toBe(false);
		expect(s.row().on).toBe(false);
		expect(timingsMode(where({ store }))).toBe('off');
	});

	it('off while the recorder is still loading stops it as it lands; on again starts one', async () => {
		const first = recorder();
		const load = vi.fn(() => Promise.resolve(first));
		const s = createTimingsSwitch(where(), load);
		s.set(false);
		await settled();
		expect(first.stop).toHaveBeenCalled();
		expect(s.live).toBeNull();
		s.set(true);
		await settled();
		expect(load).toHaveBeenCalledTimes(2);
		expect(s.live).not.toBeNull();
	});

	it('says the day the last session was sent, and when this page is not the live game', () => {
		const load = () => Promise.resolve(recorder());
		const { store } = memory({ [TIMINGS_SENT_KEY]: '2026-12-30' });
		expect(createTimingsSwitch(where({ store }), load).row().about).toContain('2026-12-30');
		expect(createTimingsSwitch(where(), load).row().about).toMatch(/none sent yet/i);
		const local = createTimingsSwitch(where({ origin: 'http://localhost:5173' }), load);
		expect(local.row().about).toMatch(/live game only/i);
		// Stored text that is no day is not shown.
		const odd = memory({ [TIMINGS_SENT_KEY]: '<b>hi' });
		expect(createTimingsSwitch(where({ store: odd.store }), load).row().about).not.toContain('<b>');
	});

	it('locking the device leaves nothing of it behind', async () => {
		const { store, kept } = memory({
			[TIMINGS_KEY]: '1',
			[TIMINGS_QUEUE_KEY]: '[]',
			[TIMINGS_SENT_KEY]: '2026-12-30'
		});
		const live = recorder();
		const s = createTimingsSwitch(where({ store }), () => Promise.resolve(live));
		await settled();
		s.forget();
		expect(live.stop).toHaveBeenCalled();
		expect([...kept.keys()]).toEqual([]);
	});

	it('a recorder that will not load, or a blocked store, is silent', async () => {
		const s = createTimingsSwitch(where({ store: refusing }), () =>
			Promise.reject(new Error('offline'))
		);
		expect(s.row().on).toBe(true);
		await settled();
		expect(s.live).toBeNull();
		expect(() => s.set(false)).not.toThrow();
		expect(s.row().on).toBe(false);
	});
});
