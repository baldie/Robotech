import { describe, expect, it } from 'vitest';
import { buildPath } from '../mission/path';
import { NEW_SDF1_LAYOUT } from '../mission/breach';
import { intruderRoute } from '../mission/sequencer';
import { PROMETHEUS_DECK } from '../intro/launch';
import { shipLength } from '../sdf1';
import {
	barrierConflicts,
	barrierLook,
	DISC_RADIUS,
	EVENT_MS,
	GAP_LOW_MS,
	GAP_MS,
	planBarrier,
	startBarrier,
	stepBarrier,
	type BarrierState
} from './barrier';

const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
	Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The battle-facing face the disc rides (#589), canon x of its plane. */
const FACE_X = -289.5;

describe('where the disc goes, on the SDF-1', () => {
	const { breach: SDF1_BREACH, ...ship } = NEW_SDF1_LAYOUT;
	it('keeps clear of the deck lane, the breach and the intruder path, on the battle-facing hull', () => {
		const failures: string[] = [];
		// The intruder's real route from a few places the player may be looking from.
		const poses = [
			{ position: { x: 0, y: 0, z: -1150 * 5 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
			{ position: { x: 2000, y: -300, z: 1500 }, orientation: { x: 0, y: 1, z: 0, w: 0 } }
		];
		const routes = poses.map(
			(p) => buildPath(intruderRoute(p, { breach: SDF1_BREACH, ...ship }), 12).samples
		);
		for (let n = 0; n < 400; n++) {
			for (const lowPower of [false, true]) {
				const ev = planBarrier(n * 7919, n, lowPower);
				const spots = [
					ev.point,
					ev.rest,
					...[0.25, 0.5, 0.75].map((t) => ({
						x: ev.point.x,
						y: ev.rest.y + (ev.point.y - ev.rest.y) * t,
						z: ev.rest.z + (ev.point.z - ev.rest.z) * t
					}))
				];
				for (const s of spots) {
					const hit = barrierConflicts(s);
					if (hit.length) failures.push(`${n}: ${hit.join()} at ${JSON.stringify(s)}`);
					// Independent of the module's boxes: the deck's run, the breach's window.
					const overDeck =
						s.x > shipLength(-395) - DISC_RADIUS &&
						s.x < PROMETHEUS_DECK.bowX &&
						s.y < PROMETHEUS_DECK.top + shipLength(40) + DISC_RADIUS &&
						s.z > shipLength(114) - DISC_RADIUS;
					if (overDeck) failures.push(`${n}: over the deck at ${JSON.stringify(s)}`);
					const c = SDF1_BREACH.center;
					if (dist(s, c) < DISC_RADIUS + SDF1_BREACH.halfWidth) {
						failures.push(`${n}: on the breach at ${JSON.stringify(s)}`);
					}
					for (const route of routes) {
						for (const r of route) {
							if (dist(s, r) < DISC_RADIUS) failures.push(`${n}: on the intruder's route`);
						}
					}
					// On the hull's front: the chest's front face.
					if (Math.abs(s.x - shipLength(FACE_X)) > 20) {
						failures.push(`${n}: off the face ${s.x}`);
					}
				}
			}
		}
		expect(failures).toEqual([]);
	});

	it('varies: not one fixed spot', () => {
		const spots = new Set<string>();
		for (let n = 0; n < 20; n++) spots.add(JSON.stringify(planBarrier(1, n, false).point));
		expect(spots.size).toBeGreaterThan(10);
	});
});

/** Runs the scheduler for `ms` in `dt` steps; returns every event's start and the most discs seen at once. */
function run(seed: number, ms: number, dt: number, lowPower = false, allowed = () => true) {
	let state: BarrierState = startBarrier(seed);
	const starts: number[] = [];
	let maxUp = 0;
	for (let t = 0; t < ms; t += dt) {
		const step = stepBarrier(state, dt, allowed(), lowPower);
		state = step.state;
		if (step.began) starts.push(t);
		const up = state.event && barrierLook(state.event, state.ageMs) ? 1 : 0;
		maxUp = Math.max(maxUp, up);
	}
	return { starts, maxUp };
}

describe('the cadence', () => {
	it('starts at once, then every 5 to 9 s, one at a time', () => {
		const failures: string[] = [];
		for (const dt of [16, 48, 100]) {
			for (let seed = 0; seed < 20; seed++) {
				const { starts, maxUp } = run(seed, 300_000, dt);
				if (starts[0] !== 0) failures.push(`seed ${seed}: first at ${starts[0]}`);
				if (maxUp > 1) failures.push(`seed ${seed}: ${maxUp} up`);
				for (let i = 1; i < starts.length; i++) {
					const gap = starts[i]! - starts[i - 1]!;
					if (gap < GAP_MS[0] - dt || gap > GAP_MS[1] + dt)
						failures.push(`seed ${seed}: gap ${gap}`);
				}
				if (starts.length < 30) failures.push(`seed ${seed}: only ${starts.length} in 300 s`);
			}
		}
		expect(failures).toEqual([]);
		expect(EVENT_MS).toBeLessThan(GAP_MS[0]);
	});

	it('bursts of eight bolts, five on low power', () => {
		expect(planBarrier(3, 1).hits.length).toBe(8);
		expect(planBarrier(3, 1, true).hits.length).toBe(5);
	});

	it('is rarer on a low-power device', () => {
		const { starts } = run(3, 300_000, 50, true);
		const gaps = starts.slice(1).map((t, i) => t - starts[i]!);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(GAP_LOW_MS[0] - 50);
	});

	it('is cut while not allowed (before launch, from contact) and starts none', () => {
		let state = startBarrier(5);
		state = stepBarrier(state, 16, true).state;
		expect(state.event).not.toBeNull();
		state = stepBarrier(state, 16, false).state;
		expect(state.event).toBeNull();
		let began = 0;
		for (let i = 0; i < 1000; i++) {
			const step = stepBarrier(state, 16, false);
			state = step.state;
			if (step.began) began++;
		}
		expect(began).toBe(0);
	});
});

describe('the look of an event', () => {
	it('slides in, takes the burst with rings and a flash, then dims', () => {
		const ev = planBarrier(1, 0);
		expect(barrierLook(ev, -1)).toBeNull();
		expect(barrierLook(ev, EVENT_MS)).toBeNull();
		const start = barrierLook(ev, 1)!;
		expect(start.fade).toBeLessThan(0.05);
		let rings = 0;
		let flash = 0;
		let bolts = 0;
		for (let t = 0; t < EVENT_MS; t += 16) {
			const look = barrierLook(ev, t)!;
			rings = Math.max(rings, look.rings.length);
			flash = Math.max(flash, look.flash);
			bolts = Math.max(bolts, look.bolts.length);
		}
		expect(rings).toBeGreaterThan(0);
		expect(flash).toBeGreaterThan(0.9);
		expect(bolts).toBeGreaterThan(0);
		const end = barrierLook(ev, EVENT_MS - 1)!;
		expect(end.fade).toBeLessThan(0.05);
	});

	it('emits hitFired when bolts land on the disc, and never while not allowed', () => {
		let state = startBarrier(1);
		let fired = 0;
		for (let t = 0; t < EVENT_MS; t += 16) {
			const step = stepBarrier(state, 16, true);
			state = step.state;
			if (step.hitFired) fired++;
		}
		expect(fired).toBeGreaterThan(0);
		// While disallowed, no hit fires.
		const cut = stepBarrier(state, 16, false);
		expect(cut.hitFired).toBe(false);
	});
});
