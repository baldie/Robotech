/**
 * What the GU-11's brass lies on (#4491), as main.ts hands it to
 * `stepCasings`: the U.N. Spacy hangar's lift as drawn, its deck riding the
 * shaft and its leaves over it, and the levels' road ramps and stairs. Brass
 * lying on the deck goes down to the hall and back up with it, through its
 * stops and reversals, neither hovering over it nor sunk in it; brass on a
 * ramp rolls down it to the street and settles.
 */
import { describe, expect, it } from 'vitest';
import { seeded } from '../core/breach/random';
import { levelsOf, type Ramp } from '../core/city/levels';
import { cityLayout } from '../core/city/simCity';
import { GRAVITY_SCALE } from '../core/gravityScale';
import {
	CASING,
	createCasingPool,
	ejectCasing,
	stepCasings,
	type Casing,
	type CasingStrike
} from '../core/gun/casings';
import { advance, createAccumulator, STEP_MS } from '../core/loop';
import { createLift, LIFT, type SpacyLift } from '../core/spacy/lift';
import { brassFloor } from './brassFloor';
import { hangarPose, SPACY_LOOK } from './city/spacyHangarView';

const DT = 1 / 60;
const layout = cityLayout('', 7);
const hangars = layout.spacyHangars ?? [];
const h = hangars[0]!;
const ramps = levelsOf(layout).ramps;
const road = ramps.find((r) => r.kind === 'road')!;
const stairs = ramps.find((r) => r.kind === 'stairs')!;

/** Along a ramp from its foot (0) to its top (1), in its middle across. */
function onRamp(r: Ramp, t: number): { x: number; z: number } {
	const alongX = r.high[0] === 'x';
	const up = r.high[1] === '1';
	const [a, b] = alongX ? [r.x0, r.x1] : [r.z0, r.z1];
	const s = up ? a + (b - a) * t : b - (b - a) * t;
	const mid = alongX ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
	return alongX ? { x: s, z: mid } : { x: mid, z: s };
}

/** The deck's top as the hangar's view draws it, for a lift state. */
const deckY = (lift: SpacyLift) => hangarPose(h, lift).deckY;

/** The player's lift at the first hangar: `deck` 0 up to 1 down, the door open, riding `ride`. */
const liftAt = (deck: number, ride: SpacyLift['ride'], door = 1): SpacyLift => ({
	...createLift(0),
	deck,
	ride,
	door
});

/** Brass over the hangar's lift, stepped as main.ts steps it on the lift's state each frame. */
function hangarBrass() {
	const pool = createCasingPool(CASING.cap.desktop);
	const strikes: CasingStrike[] = [];
	const random = seeded(4491);
	let lift = liftAt(0, null);
	let was = brassFloor({ layout, lift });
	const floor = () => brassFloor({ layout, lift }, was);
	return {
		strikes,
		brass: () => pool.casings.filter((c) => c.live),
		get lift() {
			return lift;
		},
		/** `n` rounds' brass out of a pod a Guardian's height over the street (or `over` the deck), kicked across it. */
		fire(n: number, over = h.ground + 7 - deckY(lift)) {
			const port = { x: h.at.x - 5, y: deckY(lift) + over, z: h.at.z };
			const f = floor();
			for (let i = 0; i < n; i++)
				ejectCasing(pool, port, { x: 1, y: 0, z: 0 }, f.floorAt(port.x, port.z, port.y), random);
		},
		/**
		 * `s` seconds of frames `frameMs` long each, the lift stepped by `next` on the
		 * run's own 60 Hz accumulator as main.ts steps it: none, one or more ticks a frame.
		 */
		onFrames(
			s: number,
			frameMs: () => number,
			next: (l: SpacyLift) => SpacyLift,
			each: () => void = () => {}
		) {
			let acc = createAccumulator();
			for (let ms = 0; ms < s * 1000;) {
				const dt = frameMs();
				ms += dt;
				acc = advance(acc, dt);
				for (let k = 0; k < acc.steps; k++) lift = next(lift);
				const f = floor();
				stepCasings(pool, dt / 1000, strikes, f.floorAt, f.moving);
				was = f;
				each();
			}
		},
		/** `s` seconds with the lift as `next` makes it each frame, `each` after every frame. */
		on(s: number, next: (l: SpacyLift) => SpacyLift = (l) => l, each: () => void = () => {}) {
			for (let i = 0; i < Math.round(s / DT); i++) {
				lift = next(lift);
				const f = floor();
				stepCasings(pool, DT, strikes, f.floorAt, f.moving);
				was = f;
				each();
			}
		}
	};
}

/** One frame of a ride, as core/spacy/lift steps the deck: down to 1 or up to 0, stopping there. */
const riding =
	(dir: 'down' | 'up') =>
	(l: SpacyLift): SpacyLift => {
		const deck = Math.min(
			1,
			Math.max(0, l.deck + ((dir === 'down' ? 1 : -1) * DT * 1000) / LIFT.rideMs)
		);
		const done = dir === 'down' ? deck >= 1 : deck <= 0;
		return { ...l, deck, ride: done ? null : dir };
	};

/** On the pad, clear of its edge. */
const onPad = (c: Casing) =>
	c.x > h.pad.x0 + 0.2 && c.x < h.pad.x1 - 0.2 && c.z > h.pad.z0 + 0.2 && c.z < h.pad.z1 - 0.2;

describe('what the GU-11 brass lies on (#4491)', () => {
	it('has a hangar with a lift, a road ramp and a flight of stairs to test on', () => {
		expect(h).toBeTruthy();
		expect(road).toBeTruthy();
		expect(stairs).toBeTruthy();
	});

	it('lies on a road ramp as drawn, smooth from its foot to its top', () => {
		const { floorAt } = brassFloor({ layout });
		for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
			const p = onRamp(road, t);
			expect(floorAt(p.x, p.z, road.y1 + 2)).toBeCloseTo(road.y0 + (road.y1 - road.y0) * t, 3);
		}
	});

	it('lies on each tread of a flight of stairs, a riser over the one below', () => {
		const { floorAt } = brassFloor({ layout });
		const n = Math.max(1, Math.ceil((stairs.y1 - stairs.y0) / stairs.riser - 1e-9));
		for (const k of [0, 3, n - 1]) {
			const p = onRamp(stairs, (k + 0.5) / n);
			expect(floorAt(p.x, p.z, stairs.y1 + 2)).toBeCloseTo(
				stairs.y0 + ((k + 1) * (stairs.y1 - stairs.y0)) / n,
				3
			);
		}
	});

	it("over the hangar's shut door is the leaves' top; open, the deck wherever it rides", () => {
		const top = h.ground + SPACY_LOOK.rise + SPACY_LOOK.leafDepth;
		const shut = brassFloor({ layout, lift: createLift(0) });
		expect(shut.floorAt(h.at.x, h.at.z, h.ground + 5)).toBeCloseTo(top, 6);
		expect(shut.moving).toBe(false);
		for (const deck of [0, 0.3, 0.7, 1]) {
			const lift = liftAt(deck, deck < 1 ? 'down' : null);
			const f = brassFloor({ layout, lift });
			expect(f.floorAt(h.at.x + 1, h.at.z - 1, h.ground + 5)).toBeCloseTo(deckY(lift), 6);
			expect(f.moving).toBe(deck < 1);
		}
	});

	it('brass lying on the deck rides it down to the hall and back up, through the stops, on it all the way', () => {
		const b = hangarBrass();
		b.fire(12);
		b.on(3);
		expect(b.brass()).toHaveLength(12);
		for (const c of b.brass()) {
			expect(onPad(c)).toBe(true);
			expect(c.resting).toBe(true);
			expect(c.y).toBeCloseTo(deckY(b.lift) + CASING.radius, 3);
		}
		const spots = new Map(b.brass().map((c) => [c, { x: c.x, z: c.z }]));
		const heard = b.strikes.length;
		let deepest = Infinity;
		const held = () => {
			const top = deckY(b.lift) + CASING.radius;
			deepest = Math.min(deepest, top);
			for (const c of b.brass()) {
				// Neither over the deck nor in it, and where it lay.
				expect(Math.abs(c.y - top)).toBeLessThan(0.02);
				expect(c.x).toBe(spots.get(c)!.x);
				expect(c.z).toBe(spots.get(c)!.z);
			}
		};
		b.on(0.5, (l) => ({ ...l, ride: 'down' }), held);
		// A ride runs to its stop once started (core/spacy/lift): it turns about only there.
		const down = () => b.on(LIFT.rideMs / 1000 + 0.2, riding('down'), held);
		const up = () => b.on(LIFT.rideMs / 1000 + 0.2, riding('up'), held);
		const stop = () => b.on(1, (l) => l, held);
		down();
		expect(b.lift.deck).toBe(1);
		// Straight back up from the bottom, a stop at the top, down, a stop at the bottom, up.
		up();
		expect(b.lift.deck).toBe(0);
		stop();
		down();
		stop();
		up();
		stop();
		expect(b.lift.deck).toBe(0);
		expect(deepest).toBeLessThan(h.floor + 1);
		expect(b.strikes).toHaveLength(heard);
	});

	it('brass thrown onto the deck as it rides lands on it and goes down with it', () => {
		const b = hangarBrass();
		b.on(0.1, () => liftAt(0.05, 'down'));
		b.fire(12);
		b.on(LIFT.rideMs / 1000 + 0.2, riding('down'), () => {
			const top = deckY(b.lift) + CASING.radius;
			for (const c of b.brass()) if (onPad(c)) expect(c.y).toBeGreaterThan(top - 0.02);
		});
		b.on(3);
		expect(b.lift.deck).toBe(1);
		expect(b.brass()).toHaveLength(12);
		for (const c of b.brass()) {
			expect(onPad(c)).toBe(true);
			expect(c.resting).toBe(true);
			expect(c.y).toBeCloseTo(deckY(b.lift) + CASING.radius, 3);
		}
	});

	/** Frame times (ms) a screen gives: steady at a rate, or 60 Hz give or take a fifth each frame. */
	const SCREENS: readonly (readonly [string, () => () => number])[] = [
		...[30, 59, 60, 61, 75, 90, 120, 144, 240].map(
			(hz) => [`${hz} Hz`, () => () => 1000 / hz] as const
		),
		[
			'60 Hz, each frame up to 20% long or short',
			() => {
				const random = seeded(4503);
				return () => STEP_MS * (0.8 + 0.4 * random());
			}
		]
	];

	it.each(SCREENS)('lying brass stays on the riding deck, down and up, at %s', (_, screen) => {
		const b = hangarBrass();
		b.fire(12);
		b.on(3);
		for (const c of b.brass()) expect(c.resting).toBe(true);
		const heard = b.strikes.length;
		const frame = screen();
		let gap = 0;
		const held = () => {
			for (const c of b.brass()) gap = Math.max(gap, Math.abs(c.y - deckY(b.lift) - CASING.radius));
		};
		for (const dir of ['down', 'up', 'down'] as const) {
			b.onFrames(LIFT.rideMs / 1000 + 0.3, frame, riding(dir), held);
			expect(b.lift.deck).toBe(dir === 'down' ? 1 : 0);
			b.onFrames(0.5, frame, (l) => l, held);
		}
		expect(b.brass()).toHaveLength(12);
		expect(gap).toBeLessThan(0.001);
		expect(b.strikes).toHaveLength(heard);
	});

	/**
	 * How hard (m/s) a thing kicked `up` from `over` the deck's top meets the deck riding
	 * down from `deck`, worked out in fine steps off the deck's drawn height alone.
	 */
	function closing(deck: number, over: number, up: number): number {
		const dt = 1e-4;
		const at = (t: number) =>
			deckY(liftAt(Math.min(1, deck + (t * 1000) / LIFT.rideMs), 'down')) + CASING.radius;
		let y = at(0) - CASING.radius + over;
		let v = up;
		for (let t = dt; ; t += dt) {
			v -= CASING.gravity * GRAVITY_SCALE * dt;
			y += v * dt;
			if (y <= at(t)) return (at(t) - at(t - dt)) / dt - v;
		}
	}

	it.each(SCREENS)(
		'brass fired onto the deck riding down strikes it no harder than it closes on it, at %s',
		(_, screen) => {
			const b = hangarBrass();
			// Under way, near its fastest: about 9 m/s down.
			b.on(0.1, () => liftAt(0.4, 'down'));
			const frame = screen();
			// A short drop, so all of them meet the deck while it still rides fast.
			b.fire(12, 1);
			b.onFrames(LIFT.rideMs / 1000, frame, riding('down'));
			b.onFrames(2, frame, (l) => l);
			expect(b.strikes.length).toBeGreaterThan(0);
			const hardest = closing(0.4, 1, CASING.up * (1 + CASING.spread / 2));
			for (const s of b.strikes) expect(s.speed).toBeLessThan(hardest + 0.5);
			for (const c of b.brass()) {
				expect(c.resting).toBe(true);
				expect(c.y).toBeCloseTo(deckY(b.lift) + CASING.radius, 3);
			}
		}
	);

	it('brass lying on the deck at the street stays under the leaves as they shut over it', () => {
		const b = hangarBrass();
		b.fire(12);
		b.on(3);
		const top = deckY(b.lift) + CASING.radius;
		b.on(LIFT.doorMs / 1000 + 0.2, (l) => ({
			...l,
			door: Math.max(0, l.door - (DT * 1000) / LIFT.doorMs)
		}));
		expect(b.lift.door).toBe(0);
		for (const c of b.brass()) expect(c.y).toBeCloseTo(top, 3);
	});

	it('brass lying on the shut leaves drops onto the deck as they part, and none is left in the air', () => {
		const b = hangarBrass();
		b.on(0.1, () => createLift(0));
		b.fire(12);
		b.on(3);
		const top = h.ground + SPACY_LOOK.rise + SPACY_LOOK.leafDepth + CASING.radius;
		for (const c of b.brass()) expect(c.y).toBeCloseTo(top, 3);
		b.on(LIFT.doorMs / 1000 + 1, (l) => ({
			...l,
			door: Math.min(1, l.door + (DT * 1000) / LIFT.doorMs)
		}));
		expect(b.lift.door).toBe(1);
		for (const c of b.brass()) expect(c.y).toBeCloseTo(deckY(b.lift) + CASING.radius, 3);
	});

	it('brass on a road ramp rolls down it to the street at its foot and settles there', () => {
		const { floorAt } = brassFloor({ layout });
		const pool = createCasingPool(4);
		const start = onRamp(road, 0.9);
		const y = floorAt(start.x, start.z, road.y1 + 2);
		ejectCasing(pool, { x: start.x, y: y + 0.3, z: start.z }, { x: 0, y: 0, z: 0 }, y, () => 0.5);
		const c = pool.casings.find((k) => k.live)!;
		for (let i = 0; i < 20 / DT; i++) stepCasings(pool, DT, [], floorAt);
		const foot = onRamp(road, 0);
		const alongX = road.high[0] === 'x';
		const down = road.high[1] === '1' ? -1 : 1;
		const past = alongX ? (c.x - foot.x) * down : (c.z - foot.z) * down;
		const across = alongX ? c.z - start.z : c.x - start.x;
		expect(c.resting).toBe(true);
		expect(past).toBeGreaterThan(0);
		expect(Math.abs(across)).toBeLessThan(1);
		expect(c.y).toBeCloseTo(floorAt(c.x, c.z, c.y) + CASING.radius, 3);
		expect(floorAt(c.x, c.z, c.y)).toBeLessThan(road.y0 + 0.5);
	});
});
