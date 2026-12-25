import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { lookRotation } from '../mission/sequencer';
import { cityProxies, createCityGraze } from '../city/biome';
import { cityLayout } from '../city/layout';
import {
	createMode,
	defaultGuardianTuning,
	FOOT_RADIUS,
	stepGuardian,
	tapForm,
	tuningAt,
	type GuardianWorld,
	type ModeState
} from './guardian';
import { bodyHeight, buriedTop, insideAny, openSpot, roofOver } from './headroom';

const tuning = { ...defaultGuardianTuning };
const { footHeight, stepUp } = tuning;
/** The street: its top face is y = 0. */
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 });
/** A building 40 m on a side and 16 m tall, centred on the origin. */
const building: Box = box({ x: 0, y: 8, z: 0 }, { x: 20, y: 8, z: 20 });
/** A slab 40 m on a side from 8 m to 9 m up: a ceiling lower than the machine. */
const slab: Box = box({ x: 0, y: 8.5, z: 0 }, { x: 20, y: 0.5, z: 20 });
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const forward: InputIntent = { ...still, pitch: -1 };
const east = lookRotation({ x: 1, y: 0, z: 0 });

const worldOf = (ground: readonly Box[]): GuardianWorld => ({
	graze: (_, after) => ({ state: after, contact: null }),
	grazeRadius: defaultGrazeTuning.radius,
	ground,
	minSpeed: 40
});

function run(
	mode: ModeState,
	craft: FlightState,
	world: GuardianWorld,
	seconds: number,
	intent: InputIntent = still
) {
	for (let t = 0; t < seconds * 1000; t += STEP_MS)
		({ mode, craft } = stepGuardian(mode, craft, intent, STEP_MS, tuning, world));
	return { mode, craft };
}

const settled = (): ModeState => ({ ...tapForm(createMode()), progress: 1, grounded: true });
const at = (x: number, y: number, z: number, speed = 0): FlightState => ({
	position: { x, y, z },
	orientation: east,
	speed
});
/** The soles' height: the pivot less its height in the pose it stands in (parked, it stands taller). */
const soles = (mode: ModeState, craft: FlightState) =>
	craft.position.y - tuningAt(tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;
/** Outside the building's footprint, on plan. */
const outside = (p: { x: number; z: number }, b: Box) =>
	Math.abs(p.x - b.center.x) >= b.half.x || Math.abs(p.z - b.center.z) >= b.half.z;

describe('the checks (#865)', () => {
	it('stands buried legs on the box they are in, while its top is under the pivot', () => {
		expect(buriedTop([street, building], { x: 0, y: 14, z: 0 }, 19)).toBeCloseTo(16, 6);
		// Not buried: nothing between the probe and the pivot.
		expect(buriedTop([street, building], { x: 0, y: 17, z: 0 }, 22)).toBeNull();
		// The pivot inside too: that is no ground, it is inside.
		expect(buriedTop([street, building], { x: 0, y: 2, z: 0 }, 8)).toBeNull();
	});

	it('finds a ceiling lower than the machine, and none with room to spare', () => {
		const h = bodyHeight(footHeight);
		expect(roofOver([street, slab], 0, 0, stepUp, h)).toBeCloseTo(8, 6);
		expect(roofOver([street, slab], 30, 0, stepUp, h)).toBeNull();
		expect(
			roofOver([street, box({ x: 0, y: 30, z: 0 }, { x: 20, y: 1, z: 20 })], 0, 0, stepUp, h)
		).toBeNull();
	});

	it('knows a machine inside a solid from one beside it or on it', () => {
		expect(insideAny([street, building], { x: 0, y: footHeight, z: 0 })).toBe(true);
		expect(insideAny([street, building], { x: 25, y: footHeight, z: 0 })).toBe(false);
		expect(insideAny([street, building], { x: 0, y: 16 + footHeight, z: 0 })).toBe(false);
	});

	it('finds the nearest open street outside, the legs clear of the walls', () => {
		const spot = openSpot(
			[street, building],
			15,
			0,
			0,
			stepUp,
			bodyHeight(footHeight),
			FOOT_RADIUS
		)!;
		expect(spot.ground).toBeCloseTo(0, 6);
		expect(spot.x).toBeGreaterThanOrEqual(20 + FOOT_RADIUS);
		expect(spot.x).toBeLessThan(20 + FOOT_RADIUS + 3);
		expect(Math.abs(spot.z)).toBeLessThan(3);
	});
});

describe('room for the whole machine (#865)', () => {
	it('lands a fighter transformed low over a roof on the roof, never through it', () => {
		const world = worldOf([street, building]);
		for (const above of [1.5, 2, 3, 4, 5, 6]) {
			const { mode, craft } = run(tapForm(createMode()), at(0, 16 + above, 0, 5), world, 3);
			expect(mode.grounded, `${above} m over the roof`).toBe(true);
			expect(soles(mode, craft), `${above} m over the roof`).toBeCloseTo(16, 3);
		}
	});

	it('refuses a landing under a slab lower than the machine: it is put out on the street', () => {
		const world = worldOf([street, slab]);
		const air: ModeState = { ...settled(), grounded: false };
		const { mode, craft } = run(air, at(0, 1 + footHeight, 5), world, 2);
		expect(mode.grounded).toBe(true);
		expect(soles(mode, craft)).toBeCloseTo(0, 3);
		expect(outside(craft.position, slab)).toBe(true);
	});

	it('puts a machine found inside a building out on the nearest street', () => {
		const world = worldOf([street, building]);
		const { mode, craft } = stepGuardian(
			settled(),
			at(12, footHeight, 3),
			still,
			STEP_MS,
			tuning,
			world
		);
		expect(mode.grounded).toBe(true);
		expect(soles(mode, craft)).toBeCloseTo(0, 3);
		expect(craft.position.x).toBeGreaterThanOrEqual(20 + FOOT_RADIUS);
		// And it stays out.
		const after = run(mode, craft, world, 1);
		expect(outside(after.craft.position, building)).toBe(true);
	});

	it('leaves a machine walking the open street alone', () => {
		const world = worldOf([street, building]);
		const { craft } = run(settled(), at(-200, footHeight, 100), world, 2, forward);
		expect(craft.position.z).toBeCloseTo(100, 6);
		expect(craft.position.x).toBeGreaterThan(-200);
	});
});

/**
 * A slanted roof (#3079): 40 m on a side, its ridge 20 m up at -x and its low
 * edge 12 m up at +x, so its top is 16 - x / 5.
 */
const slanted: Box = {
	...box({ x: 0, y: 10, z: 0 }, { x: 20, y: 10, z: 20 }),
	slope: { axis: 'x', sign: 1, drop: 8 }
};
const slantAt = (x: number) => 16 - x / 5;
/** `slanted` turned a quarter about +y: the same roof, its slant falling along world z. */
const turned: Box = {
	...slanted,
	orientation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }
};

describe('a slanted roof is solid only up to its slant (#3079)', () => {
	const h = bodyHeight(footHeight);

	it('is no ceiling over the machine standing on it, and still one from under it', () => {
		for (const x of [-15, -5, 0, 5, 15]) {
			const top = slantAt(x);
			expect(roofOver([street, slanted], x, 0, top + stepUp, top + h), `x ${x}`).toBeNull();
		}
		expect(roofOver([street, slanted], 15, 0, stepUp, h)).toBeCloseTo(0, 6);
		// A slab over the low side is a ceiling, slant or no slant.
		const over: Box = box({ x: 15, y: 18, z: 0 }, { x: 4, y: 0.5, z: 4 });
		expect(roofOver([street, slanted, over], 15, 0, 13 + stepUp, 13 + h)).toBeCloseTo(17.5, 6);
	});

	it('has the machine inside it only under its slant, whichever way it is turned', () => {
		expect(insideAny([slanted], { x: 15, y: 13.5, z: 0 })).toBe(false);
		expect(insideAny([slanted], { x: 15, y: 12.5, z: 0 })).toBe(true);
		expect(insideAny([slanted], { x: -15, y: 18.5, z: 0 })).toBe(true);
		const low = rotateVector(turned.orientation, { x: 15, y: 0, z: 0 });
		expect(insideAny([turned], { ...low, y: 13.5 })).toBe(false);
		expect(insideAny([turned], { ...low, y: 12.5 })).toBe(true);
		expect(insideAny([turned], { x: -low.x, y: 18.5, z: -low.z })).toBe(true);
	});

	it('is open ground to put a machine on', () => {
		const spot = openSpot([street, slanted], 10, 0, slantAt(10), stepUp, h, FOOT_RADIUS)!;
		expect(spot.x).toBeCloseTo(10, 6);
		expect(spot.z).toBeCloseTo(0, 6);
		expect(spot.ground).toBeCloseTo(slantAt(10), 6);
		// Never where the legs would reach into a wall standing on it.
		const wall: Box = box({ x: 12, y: 20, z: 0 }, { x: 1, y: 10, z: 20 });
		const clear = openSpot([street, slanted, wall], 10, 0, slantAt(10), stepUp, h, FOOT_RADIUS)!;
		expect(Math.abs(clear.x - 12)).toBeGreaterThanOrEqual(1 + FOOT_RADIUS);
	});

	it('counts a box with cuts only where they leave it, as the ground query does', () => {
		// The same slant as a cut plane (collision/cuts): x / 5 + y <= 6, box-local.
		const l = Math.hypot(0.2, 1);
		const cut: Box = {
			...box({ x: 0, y: 10, z: 0 }, { x: 20, y: 10, z: 20 }),
			cuts: [{ normal: { x: 0.2 / l, y: 1 / l, z: 0 }, offset: 6 / l }]
		};
		expect(roofOver([street, cut], 15, 0, 13 + stepUp, 13 + h)).toBeNull();
		expect(insideAny([cut], { x: 15, y: 13.5, z: 0 })).toBe(false);
		expect(insideAny([cut], { x: 15, y: 12.5, z: 0 })).toBe(true);
	});

	it('is landed on and stood on where the machine comes down, in both forms', () => {
		for (const form of ['guardian', 'battloid'] as const)
			for (const x of [-10, 0, 8, 15]) {
				const label = `${form} at x ${x}`;
				const air: ModeState = {
					...settled(),
					grounded: false,
					...(form === 'battloid' ? { form, stand: 1 } : {})
				};
				let mode = air;
				let craft = at(x, 40, 0);
				const world = worldOf([street, slanted]);
				for (let s = 0; s < 60 * 5; s++) {
					const was = craft.position;
					({ mode, craft } = stepGuardian(mode, craft, still, STEP_MS, tuning, world));
					const moved = Math.hypot(craft.position.x - was.x, craft.position.z - was.z);
					expect(moved, `${label}, step ${s}`).toBeLessThan(1);
				}
				expect(mode.grounded, label).toBe(true);
				expect(soles(mode, craft), label).toBeCloseTo(slantAt(craft.position.x), 3);
			}
	});

	it('is walked down from the ridge with no jump', () => {
		const world = worldOf([street, slanted]);
		let mode = settled();
		let craft = at(-15, slantAt(-15) + footHeight, 0);
		for (let s = 0; s < 60 * 20 && craft.position.x < 14; s++) {
			const was = craft.position;
			({ mode, craft } = stepGuardian(mode, craft, forward, STEP_MS, tuning, world));
			const moved = Math.hypot(craft.position.x - was.x, craft.position.z - was.z);
			expect(moved, `step ${s} at x ${was.x}`).toBeLessThan(1);
			expect(soles(mode, craft), `step ${s}`).toBeGreaterThan(slantAt(craft.position.x) - 0.01);
		}
		expect(craft.position.x).toBeGreaterThanOrEqual(14);
		expect(craft.position.z).toBeCloseTo(0, 6);
	});
});

describe("Macross City's buildings (#865)", () => {
	const layout = cityLayout(7);
	const ground = cityProxies(layout, [], { cars: false });
	const world: GuardianWorld = {
		graze: createCityGraze(layout, defaultGrazeTuning, [], { cars: false }),
		grazeRadius: defaultGrazeTuning.radius,
		ground,
		minSpeed: 40
	};
	// A building with a double-height lobby (#633), its storefront glazed two storeys tall.
	const id = layout.buildings.findIndex((b) => b.tallLobby);
	const lobby = layout.buildings[id]!;
	const g = lobby.parts[0]!;
	const inPlan = (p: { x: number; y: number; z: number }) =>
		lobby.parts.some(
			(q) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1 && p.y - footHeight < q.y1 - 0.5
		);

	it('keeps a Guardian dashing into a broken storefront outside: glass is no opening for a 10 m machine', () => {
		// The craft never collides with the panes, whole or broken: the building's box stops it.
		const cz = (g.z0 + g.z1) / 2;
		const dash: InputIntent = { ...forward, boost: true };
		for (const dz of [-6, 0, 6]) {
			let mode = settled();
			let craft: FlightState = {
				position: { x: g.x0 - 30, y: g.y0 + footHeight, z: cz + dz },
				orientation: east,
				speed: 0
			};
			for (let s = 0; s < 60 * 3; s++) {
				({ mode, craft } = stepGuardian(mode, craft, dash, STEP_MS, tuning, world));
				expect(inPlan(craft.position), `step ${s}`).toBe(false);
			}
		}
	});

	it('lands a fighter transformed low over its roof on the roof, not on the lobby floor', () => {
		const top = lobby.parts.at(-1)!;
		const { mode, craft } = run(
			tapForm(createMode()),
			at((top.x0 + top.x1) / 2, top.y1 + 3, (top.z0 + top.z1) / 2, 5),
			world,
			3
		);
		expect(mode.grounded).toBe(true);
		expect(soles(mode, craft)).toBeCloseTo(top.y1, 3);
	});
});

describe("Macross City's slanted roofs (#3079)", () => {
	it('stands on the slant 30% and 70% down from the ridge, where it came down', () => {
		const layout = cityLayout(5);
		const world: GuardianWorld = {
			graze: createCityGraze(layout, defaultGrazeTuning, [], { cars: false }),
			grazeRadius: defaultGrazeTuning.radius,
			ground: cityProxies(layout, [], { cars: false }),
			minSpeed: 40
		};
		// The issue's building among them: seed 5, building 2.
		const roofs = layout.buildings
			.map((b, id) => ({ id, p: b.parts.at(-1)! }))
			.filter(({ p }) => p.shape === 'wedge' && p.slope && p.slope.drop >= 6)
			.slice(0, 4);
		expect(roofs.map((r) => r.id)).toContain(2);
		for (const { id, p } of roofs)
			for (const down of [0.3, 0.7]) {
				const { side, drop } = p.slope!;
				const k = side === 'x1' || side === 'z1' ? down : 1 - down;
				const alongX = side === 'x0' || side === 'x1';
				const x = p.x0 + (p.x1 - p.x0) * (alongX ? k : 0.5);
				const z = p.z0 + (p.z1 - p.z0) * (alongX ? 0.5 : k);
				const roof = p.y1 - drop * down;
				const air: ModeState = { ...settled(), grounded: false };
				const { mode, craft } = run(air, at(x, roof + 15, z), world, 4);
				const label = `building ${id}, ${down} down`;
				expect(mode.grounded, label).toBe(true);
				expect(Math.hypot(craft.position.x - x, craft.position.z - z), label).toBeLessThan(1);
				expect(soles(mode, craft), label).toBeCloseTo(roof, 1);
			}
	});
});
