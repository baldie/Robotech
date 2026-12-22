import { describe, expect, it } from 'vitest';
import {
	createShutters,
	shutterKey,
	doorLeaves,
	type LeafSpan,
	SHUTTERS,
	type ShutterDoor,
	type ShutterNear
} from './shutters';
import { LOBBIES } from './stream';

const door = (x: number): ShutterDoor => ({
	a: [x - 1.2, 0],
	b: [x + 1.2, 0],
	out: [0, -1],
	y0: 0.3,
	y1: 3
});
const near = (x: number, d: number, extra: Partial<ShutterNear> = {}): ShutterNear => ({
	key: shutterKey(door(x)),
	door: door(x),
	d,
	dy: 0,
	cut: false,
	...extra
});

/** Steps `n` frames of 16 ms with the same doors. */
function run(s: ReturnType<typeof createShutters>, list: ShutterNear[], n: number) {
	let last = s.step(list, 16, SHUTTERS.max);
	const sounds = [...last.sounds];
	for (let i = 1; i < n; i++) {
		last = s.step(list, 16, SHUTTERS.max);
		sounds.push(...last.sounds);
	}
	return { last, sounds };
}

describe('sci-fi shutters (#420)', () => {
	it('stand shut until the pilot comes within the open line, then go up over their time', () => {
		const s = createShutters();
		const far = run(s, [near(0, SHUTTERS.open + 0.5)], 60);
		expect(far.last.drawn[0]!.open).toBe(0);
		expect(far.sounds).toEqual([]);
		const first = s.step([near(0, SHUTTERS.open - 0.5)], 16, SHUTTERS.max);
		expect(first.sounds.map((x) => x.kind)).toEqual(['open']);
		expect(first.drawn[0]!.open).toBeGreaterThan(0);
		expect(first.drawn[0]!.open).toBeLessThan(0.05);
		// Fully up within its time, and no second sound.
		const frames = Math.ceil((SHUTTERS.seconds * 1000) / 16);
		const up = run(s, [near(0, SHUTTERS.open - 0.5)], frames);
		expect(up.last.drawn[0]!.open).toBe(1);
		expect(up.sounds).toEqual([]);
	});

	it('stay up out to the close line, then come down behind the pilot', () => {
		const s = createShutters();
		run(s, [near(0, 1)], 60);
		const between = run(s, [near(0, (SHUTTERS.open + SHUTTERS.close) / 2)], 30);
		expect(between.last.drawn[0]!.open).toBe(1);
		expect(between.sounds).toEqual([]);
		const past = run(s, [near(0, SHUTTERS.close + 0.5)], 60);
		expect(past.sounds.map((x) => x.kind)).toEqual(['close']);
		expect(past.last.drawn[0]!.open).toBe(0);
	});

	it('stay shut for a pilot a floor up or on the roof', () => {
		const s = createShutters();
		const { last, sounds } = run(s, [near(0, 1, { dy: SHUTTERS.height + 1 })], 60);
		expect(sounds).toEqual([]);
		expect(last.drawn[0]!.open).toBe(0);
		// From well above the street, not drawn at all.
		expect(s.step([near(0, 1, { dy: LOBBIES.height + 1 })], 16, SHUTTERS.max).drawn).toEqual([]);
	});

	it('draw the cut doors first, then the nearest, up to the most, fading in at reach', () => {
		const s = createShutters();
		const list = [
			near(0, 39),
			near(10, 3),
			near(20, 12),
			near(30, 40, { cut: true }),
			near(40, 20),
			near(50, 25),
			near(60, 28),
			near(70, SHUTTERS.reach + 1)
		];
		const { drawn } = s.step(list, 16, 4);
		expect(drawn.map((x) => x.door.a[0] + 1.2)).toEqual([30, 10, 20, 40]);
		// The cut one at 40 m is whole; one near the reach would be faint.
		expect(drawn[0]!.alpha).toBe(1);
		const all = s.step(list, 16, 8).drawn;
		expect(all.map((x) => x.door.a[0] + 1.2)).toEqual([30, 10, 20, 40, 50, 60, 0]);
		const faint = all.find((x) => x.door.a[0] + 1.2 === 0)!;
		expect(faint.alpha).toBeCloseTo((SHUTTERS.reach - 39) / SHUTTERS.fade);
	});

	it('forget a door out of reach and reset shut', () => {
		const s = createShutters();
		run(s, [near(0, 1)], 60);
		s.step([], 16, SHUTTERS.max);
		expect(s.step([near(0, 20)], 16, SHUTTERS.max).drawn[0]!.open).toBe(0);
		run(s, [near(0, 1)], 60);
		s.reset();
		const again = s.step([near(0, 1)], 16, SHUTTERS.max);
		expect(again.sounds.map((x) => x.kind)).toEqual(['open']);
		expect(again.drawn[0]!.open).toBeLessThan(0.05);
	});

	it('key a door by where it is, so a rebuilt one keeps its state', () => {
		expect(shutterKey(door(3))).toBe(shutterKey({ ...door(3) }));
		expect(shutterKey(door(3))).not.toBe(shutterKey(door(4)));
	});

	it('take a nearer reach, and stay shut while held, for a lift’s doors (#465)', () => {
		const s = createShutters({ open: 2, close: 3 });
		expect(run(s, [near(0, 2.5)], 60).last.drawn[0]!.open).toBe(0);
		expect(run(s, [near(0, 1.8)], 60).last.drawn[0]!.open).toBe(1);
		// Held shut with the pilot right there: it comes down, and says so once.
		const held = run(s, [near(0, 0.9, { shut: true })], 60);
		expect(held.last.drawn[0]!.open).toBe(0);
		expect(held.sounds.map((x) => x.kind)).toEqual(['close']);
	});
});

describe('split sliding leaves (#529)', () => {
	const at = (l: LeafSpan, u: number) =>
		l.from + ((u - l.uFrom) / (l.uTo - l.uFrom)) * (l.to - l.from);

	it('shut, the two leaves fill the doorway and meet at the centre seam', () => {
		const [left, right] = doorLeaves(0);
		expect(left).toEqual({ from: 0, to: 0.5, uFrom: 0, uTo: 1 });
		expect(right).toEqual({ from: 0.5, to: 1, uFrom: 1, uTo: 0 });
	});

	it('half open, each has slid a quarter of the doorway into the wall', () => {
		const [left, right] = doorLeaves(0.5);
		expect(left.to).toBeCloseTo(0.25);
		expect(right.from).toBeCloseTo(0.75);
		// What shows is the seam's half of each leaf; the rest is in the wall.
		expect(left.uFrom).toBeCloseTo(0.5);
		expect(right.uTo).toBeCloseTo(0.5);
	});

	it('open, nothing of either shows', () => {
		for (const l of doorLeaves(1)) expect(l.to - l.from).toBeCloseTo(0);
	});

	it('never shows outside the doorway, however far open', () => {
		for (let o = -0.2; o <= 1.2; o += 0.05)
			for (const l of doorLeaves(o)) {
				expect(l.from).toBeGreaterThanOrEqual(0);
				expect(l.to).toBeLessThanOrEqual(1);
				expect(l.to).toBeGreaterThanOrEqual(l.from);
			}
	});

	it('slides each leaf whole: every point of its face moves the same way, the seams apart', () => {
		for (const o of [0.1, 0.3, 0.6, 0.9]) {
			const [left, right] = doorLeaves(o);
			// A point of the face at u is where it stood shut, less (more) the slide.
			for (const u of [o + 0.01, 0.7, 1]) {
				expect(at(left, u)).toBeCloseTo(u / 2 - o / 2);
				expect(at(right, u)).toBeCloseTo(1 - u / 2 + o / 2);
			}
			expect(at(left, 1)).toBeLessThan(at(right, 1));
		}
	});
});
