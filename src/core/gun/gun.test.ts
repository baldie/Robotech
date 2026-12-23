import { describe, expect, it } from 'vitest';
import { boxOccluders } from '../world/occlusion';
import { box } from '../collision/proxy';
import { createMode, type ModeState } from '../guardian/mode';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import {
	aimAt,
	createGun,
	FIGHTER_MUZZLE,
	fighterAim,
	fighterMuzzle,
	GUN,
	gunReady,
	roundInterval,
	stepGun,
	type Aim,
	type GunState,
	pickAimHelp,
	withAimHelp,
	type GunWorld
} from './gun';

const ahead: Aim = { origin: { x: 0, y: 10, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
const open: GunWorld = { occluders: null, target: null };

/** Holds the trigger for `ms`, returning every shot and hit. */
function hold(ms: number, world = open, ready = true, gun: GunState = createGun()) {
	let shots = 0;
	let hits = 0;
	for (let t = 0; t < ms - 1e-9; t += STEP_MS) {
		const step = stepGun(gun, true, ready, ahead, world, STEP_MS);
		gun = step.gun;
		shots += step.shots.length;
		hits += step.hits;
	}
	return { gun, shots, hits };
}

describe('the gun pod fires at the canon rate (#220)', () => {
	it('is the GU-11’s 1,200 rounds a minute: one every 50 ms', () => {
		expect(GUN.roundsPerMinute).toBe(1200);
		expect(roundInterval()).toBe(50);
	});

	it('fires the first round on the step the trigger goes down', () => {
		const step = stepGun(createGun(), true, true, ahead, open, STEP_MS);
		expect(step.shots).toHaveLength(1);
	});

	it('fires 20 rounds in a second held, on 60 Hz steps', () => {
		expect(hold(1000).shots).toBe(20);
	});

	it('cannot beat the rate by tapping', () => {
		let gun = createGun();
		let shots = 0;
		// Down one step, up one step, for a second.
		for (let i = 0; i < 60; i++) {
			const step = stepGun(gun, i % 2 === 0, true, ahead, open, STEP_MS);
			gun = step.gun;
			shots += step.shots.length;
		}
		expect(shots).toBeLessThanOrEqual(20);
	});

	it('fires nothing when not ready, or with no aim', () => {
		expect(hold(1000, open, false).shots).toBe(0);
		expect(stepGun(createGun(), true, true, null, open, STEP_MS).shots).toHaveLength(0);
	});
});

describe('when it is ready', () => {
	const at = (form: ModeState['form'], progress: number): ModeState => ({
		...createMode(),
		form,
		progress
	});
	it('never mid-transform, either way, nor without a mode', () => {
		for (const fighter of [false, true]) {
			expect(gunReady(null, fighter)).toBe(false);
			expect(gunReady(at('guardian', 0), fighter)).toBe(false);
			expect(gunReady(at('guardian', 0.5), fighter)).toBe(false);
			expect(gunReady(at('fighter', 0.5), fighter)).toBe(false);
			expect(gunReady(at('fighter', 1), fighter)).toBe(false);
		}
	});
	it('in Guardian and in Battloid, legs down', () => {
		expect(gunReady(at('guardian', 1))).toBe(true);
		expect(gunReady(at('battloid', 1))).toBe(true);
	});
	it('in Fighter all the way folded, with the Fighter gun on (#547)', () => {
		expect(gunReady(createMode(), true)).toBe(true);
		// ?fightergun=off, and the mouse's sight, which only the walker reads (#360).
		expect(gunReady(createMode())).toBe(false);
	});
});

describe('in Fighter (#547)', () => {
	// Heading +x, yawed a quarter turn; and the same pitched 30 degrees nose up.
	const s = Math.SQRT1_2;
	const east = {
		position: { x: 100, y: 200, z: 50 },
		orientation: { x: 0, y: s, z: 0, w: s },
		speed: 300
	};
	it('fires from the pod beside the fuselage, below and ahead of the pivot', () => {
		const m = fighterMuzzle(east);
		expect(m.x).toBeCloseTo(100 + FIGHTER_MUZZLE.ahead);
		expect(m.y).toBeCloseTo(200 + FIGHTER_MUZZLE.up);
		// Its right, heading +x, is -z.
		expect(m.z).toBeCloseTo(50 - FIGHTER_MUZZLE.right);
		expect(FIGHTER_MUZZLE.up).toBeLessThan(0);
	});
	it('straight down the nose, pitched with it, carrying the craft’s speed', () => {
		const a = (30 * Math.PI) / 180;
		// Nose up 30 degrees: about -x in this frame tips +z up.
		const up = { x: -Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) };
		const aim = fighterAim({ ...east, orientation: { x: 0, y: 0, z: 0, w: 1 } });
		expect(aim.direction).toEqual({ x: 0, y: 0, z: 1 });
		expect(aim.carry).toBe(300);
		const pitched = fighterAim({ ...east, orientation: up });
		expect(pitched.direction.y).toBeCloseTo(Math.sin(a));
		expect(pitched.direction.z).toBeCloseTo(Math.cos(a));
	});
	it('the round arrives sooner for the speed it carries', () => {
		const wall = box({ x: 0, y: 10, z: 600 }, { x: 50, y: 50, z: 5 });
		const still = aimAt(ahead, { occluders: boxOccluders([wall]), target: null });
		const fast = aimAt({ ...ahead, carry: 500 }, { occluders: boxOccluders([wall]), target: null });
		expect(fast.to).toEqual(still.to);
		expect(fast.travelMs).toBeCloseTo((595 / (GUN.roundSpeed + 500)) * 1000);
	});
	it('hits only what the nose’s line crosses (#1032); the old round cone only with ?aimhelp=on', () => {
		const nose = fighterAim({ ...east, orientation: { x: 0, y: 0, z: 0, w: 1 } });
		const o = nose.origin;
		const on = { x: o.x, y: o.y + GUN.targetRadius - 0.1, z: o.z + 400 };
		const just = { x: o.x, y: o.y + GUN.targetRadius + 0.1, z: o.z + 400 };
		const off = 400 * Math.tan((3 * Math.PI) / 180);
		const three = { x: o.x + off, y: o.y, z: o.z + 400 };
		expect(aimAt(nose, { occluders: null, target: on }).lands).toBe('target');
		expect(aimAt(nose, { occluders: null, target: just }).lands).toBe('none');
		expect(aimAt(nose, { occluders: null, target: three }).lands).toBe('none');
		// The kill switch: 3 degrees off is inside the old 4-degree nose cone.
		const help = withAimHelp();
		expect(aimAt(nose, { occluders: null, target: three }, help).lands).toBe('target');
		const high = { x: o.x, y: o.y + 400 * Math.tan((20 * Math.PI) / 180), z: o.z + 400 };
		expect(aimAt(nose, { occluders: null, target: high }, help).lands).toBe('none');
		// Behind: never.
		expect(aimAt(nose, { occluders: null, target: { ...o, z: o.z - 400 } }, help).lands).toBe(
			'none'
		);
	});
});

describe('where a round lands', () => {
	it('down the line ahead, on the first building in the way', () => {
		const wall = box({ x: 0, y: 10, z: 300 }, { x: 20, y: 20, z: 5 });
		const shot = aimAt(ahead, { occluders: boxOccluders([wall]), target: null });
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(295);
		expect(shot.travelMs).toBeCloseTo((295 / GUN.roundSpeed) * 1000);
	});

	it('nowhere past its range', () => {
		const far = box({ x: 0, y: 10, z: GUN.range + 50 }, { x: 20, y: 20, z: 5 });
		const shot = aimAt(ahead, { occluders: boxOccluders([far]), target: null });
		expect(shot.lands).toBe('none');
		expect(shot.to.z).toBeCloseTo(GUN.range);
	});

	it('on the intruder straight ahead', () => {
		const shot = aimAt(ahead, { occluders: null, target: { x: 0, y: 10, z: 400 } });
		expect(shot.lands).toBe('target');
		expect(shot.to.z).toBeCloseTo(400 - GUN.targetRadius);
	});

	it('not on an intruder above the line (#1032): the player aims', () => {
		expect(aimAt(ahead, { occluders: null, target: { x: 0, y: 150, z: 300 } }).lands).toBe('none');
	});

	it('with ?aimhelp=on, the old tall cone finds it above the line', () => {
		expect(pickAimHelp('?aimhelp=on')).toBe(true);
		expect(pickAimHelp('')).toBe(false);
		expect(pickAimHelp('?aimhelp=off')).toBe(false);
		const help = withAimHelp();
		expect(aimAt(ahead, { occluders: null, target: { x: 0, y: 150, z: 300 } }, help).lands).toBe(
			'target'
		);
		expect(aimAt(ahead, { occluders: null, target: { x: 120, y: 10, z: 300 } }, help).lands).toBe(
			'none'
		);
	});

	it('not on an intruder off to the side, or behind', () => {
		expect(aimAt(ahead, { occluders: null, target: { x: 120, y: 10, z: 300 } }).lands).toBe('none');
		expect(aimAt(ahead, { occluders: null, target: { x: 0, y: 10, z: -300 } }).lands).toBe('none');
	});

	it('not through a building between', () => {
		const wall = box({ x: 0, y: 10, z: 200 }, { x: 20, y: 200, z: 5 });
		const shot = aimAt(ahead, { occluders: boxOccluders([wall]), target: { x: 0, y: 40, z: 400 } });
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(195);
	});
});

describe('a hit registers when the round gets there', () => {
	const target = { x: 0, y: 10, z: 307 };
	const world = { occluders: null, target };
	it('lands each round on the intruder after its flight, not before', () => {
		const flight = ((307 - GUN.targetRadius) / GUN.roundSpeed) * 1000;
		const first = stepGun(createGun(), true, true, ahead, world, STEP_MS);
		expect(first.hits).toBe(0);
		let gun = first.gun;
		let hits = 0;
		let landedAt = -1;
		for (let t = STEP_MS; t < 1000; t += STEP_MS) {
			const step = stepGun(gun, false, true, ahead, world, STEP_MS);
			gun = step.gun;
			if (step.hits && landedAt < 0) landedAt = t;
			hits += step.hits;
		}
		expect(hits).toBe(1);
		expect(landedAt).toBeGreaterThanOrEqual(flight);
		expect(landedAt).toBeLessThan(flight + STEP_MS * 1.5);
	});

	it('a held second lands about twenty', () => {
		const held = hold(1000, world);
		const after = hold(500, world, false, held.gun);
		expect(held.hits + after.hits).toBe(20);
	});
});

describe('a hit knows where it was fired from (#1486)', () => {
	it('reports the origin it left, not where the gun has moved to by the time it lands', () => {
		const target = { x: 0, y: 10, z: 800 };
		const world: GunWorld = { occluders: null, target, tag: 2 };
		const fired = stepGun(createGun(), true, true, ahead, world, STEP_MS);
		expect(fired.shots[0]!.lands).toBe('target');
		let gun = fired.gun;
		const moved: Aim = { origin: { x: 300, y: 10, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
		const froms: Vec3[] = fired.lines.map((l) => l.from);
		const tags: number[] = [...fired.tags];
		for (let i = 0; i < 120 && !froms.length; i++) {
			const step = stepGun(gun, false, true, moved, world, STEP_MS);
			gun = step.gun;
			froms.push(...step.lines.map((l) => l.from));
			tags.push(...step.tags);
		}
		expect(tags).toEqual([2]);
		expect(froms).toEqual([ahead.origin]);
	});
});
