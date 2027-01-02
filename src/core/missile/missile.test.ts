import { describe, expect, it } from 'vitest';
import { boxOccluders } from '../world/occlusion';
import { box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import { createMode } from '../guardian/mode';
import {
	AIM_UNNAMED,
	createMissiles,
	MISSILE,
	MISSILE_SLOTS,
	missilesReady,
	stepLock,
	stepMissiles,
	type Burst,
	type Missile,
	type MissileState,
	type MissileWorld
} from './missile';

const STEP = 1000 / 60;
const xy = ({ position }: Missile): [number, number] => [position.x, position.y];
/** Level, nose down +z, at cruise. */
const craft: FlightState = {
	position: { x: 0, y: 0, z: 0 },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	speed: 150
};
const ahead = (z = 600, x = 0, y = 0): MissileWorld => ({ occluders: null, target: { x, y, z } });

/** Steps until locked (or `max` steps), holding the nose on `world`. */
function lockOn(state: MissileState, world: MissileWorld, max = 200) {
	for (let i = 0; i < max && !state.lock.locked; i++)
		stepMissiles(state, false, true, craft, world, STEP);
}

describe('missilesReady (#221)', () => {
	it('fires from the fighter only: in space, or a city fighter wholly back from its legs', () => {
		expect(missilesReady(null)).toBe(true);
		expect(missilesReady(createMode())).toBe(true);
		expect(missilesReady({ ...createMode(), form: 'guardian', progress: 1 })).toBe(false);
		expect(missilesReady({ ...createMode(), form: 'battloid', progress: 1 })).toBe(false);
		// Folding back into the fighter, not yet.
		expect(missilesReady({ ...createMode(), form: 'fighter', progress: 0.5 })).toBe(false);
		// Heading for Guardian, already not.
		expect(missilesReady({ ...createMode(), form: 'guardian', progress: 0 })).toBe(false);
	});
});

describe('the lock (#221)', () => {
	it('builds over lockMs with the intruder on the nose, and holds', () => {
		let lock = { progress: 0, locked: false };
		const steps = Math.ceil(MISSILE.lockMs / STEP);
		for (let i = 0; i < steps - 1; i++) lock = stepLock(lock, craft, ahead().target, true, STEP);
		expect(lock.locked).toBe(false);
		expect(lock.progress).toBeGreaterThan(0.9);
		lock = stepLock(lock, craft, ahead().target, true, STEP);
		expect(lock.locked).toBe(true);
	});

	it('does not start outside the cone or past the range', () => {
		const wide = { x: 600, y: 0, z: 600 }; // 45 degrees off
		const far = { x: 0, y: 0, z: MISSILE.lockRange + 100 };
		for (const target of [wide, far]) {
			let lock = { progress: 0, locked: false };
			for (let i = 0; i < 120; i++) lock = stepLock(lock, craft, target, true, STEP);
			expect(lock.progress).toBe(0);
		}
	});

	it('holds a made lock in the wider cone, and drains out of it', () => {
		const locked = { progress: 1, locked: true };
		// 30 degrees off: outside the lock cone, inside the hold cone.
		const off30 = { x: Math.tan(Math.PI / 6) * 500, y: 0, z: 500 };
		expect(stepLock(locked, craft, off30, true, STEP)).toBe(locked);
		const behind = { x: 0, y: 0, z: -500 };
		let lock = stepLock(locked, craft, behind, true, STEP);
		expect(lock.locked).toBe(false);
		for (let i = 0; i < 30; i++) lock = stepLock(lock, craft, behind, true, STEP);
		expect(lock.progress).toBe(0);
	});

	it('drops at once without a target or out of the fighter', () => {
		const locked = { progress: 1, locked: true };
		expect(stepLock(locked, craft, null, true, STEP).progress).toBe(0);
		expect(stepLock(locked, craft, ahead().target, false, STEP).progress).toBe(0);
	});
});

describe('the salvo (#221)', () => {
	it('ripples the whole salvo out from the four hardpoints, then reloads', () => {
		const state = createMissiles();
		let launched = 0;
		const first = stepMissiles(state, true, true, craft, ahead(), STEP);
		expect(first.salvo).toBe(true);
		launched += first.launched;
		const rippleSteps = Math.ceil((MISSILE.salvo * MISSILE.rippleMs) / STEP);
		for (let i = 0; i < rippleSteps; i++)
			launched += stepMissiles(state, false, true, craft, ahead(), STEP).launched;
		expect(launched).toBe(MISSILE.salvo);
		expect(state.reloadMs).toBeGreaterThan(MISSILE.reloadMs - rippleSteps * STEP - 1);
		// The pods are empty: a press now does nothing.
		expect(stepMissiles(state, true, true, craft, ahead(), STEP).salvo).toBe(false);
		// Each from under a wing, left and right in turn.
		const xs = state.slots
			.filter((m) => m.gen > 0)
			.map((m) => Math.sign((m as Missile).position.x));
		expect(xs).toContain(-1);
		expect(xs).toContain(1);
	});

	it('fires nothing out of the fighter', () => {
		const state = createMissiles();
		const step = stepMissiles(state, true, false, craft, ahead(), STEP);
		expect(step.salvo).toBe(false);
		expect(state.slots.some((m) => m.live)).toBe(false);
	});

	it('loads again after reloadMs', () => {
		const state = createMissiles();
		stepMissiles(state, true, true, craft, ahead(), STEP);
		const total = MISSILE.salvo * MISSILE.rippleMs + MISSILE.reloadMs;
		for (let t = 0; t < total + STEP; t += STEP)
			stepMissiles(state, false, true, craft, { occluders: null, target: null }, STEP);
		expect(stepMissiles(state, true, true, craft, ahead(), STEP).salvo).toBe(true);
	});

	it('locked, the swarm homes and lands on a target ahead', () => {
		const state = createMissiles();
		const world = ahead(700, 80, 40);
		lockOn(state, world);
		expect(state.lock.locked).toBe(true);
		stepMissiles(state, true, true, craft, world, STEP);
		let hits = 0;
		for (let i = 0; i < 400; i++) hits += stepMissiles(state, false, true, craft, world, STEP).hits;
		expect(hits).toBeGreaterThanOrEqual(MISSILE.salvo - 1);
		expect(state.hits).toBe(hits);
	});

	it('locked on a target that moves, most still land', () => {
		const state = createMissiles();
		const target = { x: 0, y: 0, z: 600 };
		const world = { occluders: null, target };
		lockOn(state, world);
		stepMissiles(state, true, true, craft, world, STEP);
		let hits = 0;
		for (let i = 0; i < 400; i++) {
			// The intruder breaks right at 200 m/s.
			target.x += (200 * STEP) / 1000;
			hits += stepMissiles(state, false, true, craft, world, STEP).hits;
		}
		expect(hits).toBeGreaterThanOrEqual(MISSILE.salvo * 0.75);
	});

	it('unlocked, the swarm flies on down the nose and misses a target off it', () => {
		const state = createMissiles();
		const world = ahead(700, 250, 0);
		stepMissiles(state, true, true, craft, world, STEP);
		let hits = 0;
		let bursts = 0;
		for (let i = 0; i < 400; i++) {
			const step = stepMissiles(state, false, true, craft, world, STEP);
			hits += step.hits;
			bursts += step.bursts.length;
		}
		expect(hits).toBe(0);
		// Each one burns out and bursts in the air.
		expect(bursts).toBe(MISSILE.salvo);
	});

	it('curls: a missile leaves the line it is heading down, more than a straight shot would', () => {
		const state = createMissiles();
		stepMissiles(state, true, true, craft, { occluders: null, target: null }, STEP);
		let off = 0;
		for (let i = 0; i < 120; i++) {
			stepMissiles(state, false, true, craft, { occluders: null, target: null }, STEP);
			// Copied on write (#1980): the slot's missile is a new one each step.
			const m = state.slots[0]!;
			off = Math.max(off, Math.hypot(...xy(m as Missile)));
		}
		expect(off).toBeGreaterThan(10);
	});

	/** A whole salvo from `state` at `world`, and every spot each missile was at, by slot. */
	const flown = (world: MissileWorld) => {
		const state = createMissiles();
		if (world.target) lockOn(state, world);
		const paths = new Map<number, Missile['position'][]>();
		let hits = 0;
		for (let i = 0; i < 400; i++) {
			hits += stepMissiles(state, i === 0, true, craft, world, STEP).hits;
			state.slots.forEach((m, k) => {
				if (m.live) paths.set(k, [...(paths.get(k) ?? []), { ...m.position }]);
			});
		}
		return { paths: [...paths.values()], hits };
	};

	it('fans out high, low and to both sides, crosses over, and comes back in on the target (#4532)', () => {
		const { paths, hits } = flown(ahead(700));
		expect(hits).toBe(MISSILE.salvo);
		const widest = paths.map((p) =>
			p.reduce((a, b) => (Math.hypot(b.x, b.y) > Math.hypot(a.x, a.y) ? b : a))
		);
		for (const w of widest) expect(Math.hypot(w.x, w.y)).toBeGreaterThan(25);
		for (const way of [widest.map((w) => w.x), widest.map((w) => w.y)]) {
			expect(Math.max(...way)).toBeGreaterThan(25);
			expect(Math.min(...way)).toBeLessThan(-25);
		}
		for (const p of paths) expect(Math.hypot(p.at(-1)!.x, p.at(-1)!.y)).toBeLessThan(30);
		const crosses = paths.filter((p) => p.some((a) => a.x > 4) && p.some((a) => a.x < -4));
		expect(crosses.length).toBeGreaterThanOrEqual(MISSILE.salvo / 3);
	});

	it('close in it goes straighter and still lands every one, standing or breaking away (#4532)', () => {
		for (const [z, speed] of [
			[80, 0],
			[150, 0],
			[150, 100],
			[300, 200]
		] as const) {
			const target = { x: 0, y: 0, z };
			const state = createMissiles();
			const world = { occluders: null, target };
			lockOn(state, world);
			let hits = 0;
			for (let i = 0; i < 400; i++) {
				target.x += (speed * STEP) / 1000;
				hits += stepMissiles(state, i === 0, true, craft, world, STEP).hits;
			}
			expect(hits, `${z} m, ${speed} m/s`).toBe(MISSILE.salvo);
		}
	});

	it('curls only as wide as the street lets it (#4532)', () => {
		const walls = [-30, 30].map((x) => box({ x, y: 0, z: 400 }, { x: 5, y: 400, z: 390 }));
		const { hits } = flown({ occluders: boxOccluders(walls), target: { x: 0, y: 0, z: 700 } });
		expect(hits).toBe(MISSILE.salvo);
	});

	it('bursts on a building in the way', () => {
		const state = createMissiles();
		const wall = box({ x: 0, y: 0, z: 250 }, { x: 400, y: 400, z: 5 });
		const world = { occluders: boxOccluders([wall]), target: { x: 0, y: 0, z: 700 } };
		lockOn(state, world);
		stepMissiles(state, true, true, craft, world, STEP);
		let hits = 0;
		let walls = 0;
		for (let i = 0; i < 400; i++) {
			const step = stepMissiles(state, false, true, craft, world, STEP);
			hits += step.hits;
			walls += step.bursts.filter((b) => !b.onTarget && Math.abs(b.at.z - 245) < 20).length;
		}
		expect(hits).toBe(0);
		expect(walls).toBe(MISSILE.salvo);
	});

	it('reuses its pool: it never grows past its slots, salvo after salvo', () => {
		const state = createMissiles();
		const slots = state.slots;
		for (let salvo = 0; salvo < 4; salvo++) {
			stepMissiles(state, true, true, craft, ahead(), STEP);
			for (let i = 0; i < 400; i++) stepMissiles(state, false, true, craft, ahead(), STEP);
		}
		expect(state.slots).toBe(slots);
		expect(state.slots.length).toBe(MISSILE_SLOTS);
		expect(state.launched).toBe(MISSILE.salvo * 4);
	});
});

describe('a burst knows where it was fired from (#1486)', () => {
	it('carries where the craft was as it fired, wherever the craft is when it bursts', () => {
		const state = createMissiles();
		const world = ahead(500);
		lockOn(state, world);
		const bursts: Burst[] = [...stepMissiles(state, true, true, craft, world, STEP).bursts];
		// The whole salvo away from here, the craft moves on.
		for (let i = 0; i < 600 && state.queued > 0; i++)
			bursts.push(...stepMissiles(state, false, true, craft, world, STEP).bursts);
		const on = { ...craft, position: { x: 200, y: 0, z: 100 } };
		for (let i = 0; i < 60 * 10 && bursts.length < MISSILE.salvo; i++)
			bursts.push(...stepMissiles(state, false, true, on, world, STEP).bursts);
		expect(bursts.length).toBe(MISSILE.salvo);
		for (const b of bursts) expect(b.from).toEqual(craft.position);
	});
});

describe('the aim the reticle draws (#1978)', () => {
	it('is the target this step: its id, AIM_UNNAMED with none, null without one, ready or not', () => {
		const state = createMissiles();
		stepMissiles(state, false, true, craft, { ...ahead(), targetId: 7 }, STEP);
		expect(state.aim).toBe(7);
		stepMissiles(state, false, false, craft, ahead(), STEP);
		expect(state.aim).toBe(AIM_UNNAMED);
		stepMissiles(state, false, true, craft, { occluders: null, target: null }, STEP);
		expect(state.aim).toBeNull();
		// A dumbfire never locks, but the reticle still marks what it would fly at.
		stepMissiles(state, false, true, craft, { ...ahead(), load: 'dumbfire', targetId: 3 }, STEP);
		expect(state.aim).toBe(3);
	});
});
