/**
 * Cover is real (#689): a Battloid on one knee behind a wall is hidden from
 * the intruder's eyes and its rounds by the wall itself, for the rules AI
 * (guide/alert, guide/roam) and the learned mind (core/mind) alike; stood up
 * in the same place, it is not.
 */
import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { DEATH, fireOnMachine, type Kneeling } from '../death/death';
import { clearLine, sees } from '../guide/alert';
import { roamWorld, through, type RoamShot } from '../guide/roam';
import type { CityLayout } from '../city/layout';
import { actorsOf } from '../mind/learned';
import { createBody, look, onTarget } from '../mind/regult';
import { mindWorld } from '../mind/world';
import { lookRotation } from '../mission/sequencer';
import { defaultBattloidTuning } from './mode';
import { defaultCoverTuning } from './cover';

/** One building: an 11 m wall, 1.5 m thick, x 8.5..10, z -40..40, and the rest of the city empty. */
const WALL = { x0: 8.5, x1: 10, z0: -40, z1: 40, y0: 0, y1: 11 };
const layout = {
	seed: 1,
	streets: [],
	buildings: [{ lot: WALL, parts: [WALL] }],
	open: [],
	props: [],
	bridges: [],
	signs: [],
	gantries: [],
	awnings: [],
	highway: null
} as unknown as CityLayout;
const proxies = [
	box(
		{ x: (WALL.x0 + WALL.x1) / 2, y: (WALL.y0 + WALL.y1) / 2, z: 0 },
		{ x: (WALL.x1 - WALL.x0) / 2, y: (WALL.y1 - WALL.y0) / 2, z: (WALL.z1 - WALL.z0) / 2 }
	)
];
const roam = roamWorld(layout, proxies);
const minds = mindWorld(layout);

/** The machine stands on the street 4 m off the wall's +x face, facing it; the intruder is 160 m off its far side. */
const soles = { x: 14, y: 0, z: 0 };
const standing = { ...soles, y: defaultBattloidTuning.footHeight };
const kneeling = { ...soles, y: defaultCoverTuning.footHeight };
const eye = { x: -150, y: 15, z: 0 };
const facing = lookRotation({ x: 1, y: 0, z: 0 });

/** A round from its muzzle at the machine's middle, stopped as guide/roam stops one: by the wall, or flying on past. */
const round = (at: { x: number; y: number; z: number }): RoamShot => ({
	from: eye,
	to: through(roam, eye, at, 300),
	travelMs: 100,
	lands: 'world',
	kind: 'pulse'
});
const cover = (at: { x: number; y: number; z: number }): Kneeling => ({
	clear: (from) => clearLine(roam, from, at)
});

describe('cover blocks fire (#689)', () => {
	it('standing, the round flies over the wall and hits', () => {
		const shot = round(standing);
		expect(shot.to.x).toBeGreaterThan(standing.x);
		expect(fireOnMachine([shot], [], standing, DEATH).damage).toBeGreaterThan(0);
	});

	it('kneeling behind it, the wall stops the round short and it misses', () => {
		const shot = round(kneeling);
		expect(shot.to.x).toBeCloseTo(WALL.x0, 6);
		// Within the hull's radius of where it stopped, but on the cover, not on the machine.
		expect(fireOnMachine([shot], [], kneeling, DEATH).damage).toBeGreaterThan(0);
		expect(fireOnMachine([shot], [], kneeling, DEATH, cover(kneeling)).damage).toBe(0);
	});

	it('kneeling in the open, a round still hits: the knee alone is not cover', () => {
		const open = { x: 400, y: kneeling.y, z: 0 };
		const shot: RoamShot = { ...round(open), from: { x: 250, y: 15, z: 0 } };
		const flying = { ...shot, to: through(roam, shot.from, open, 300) };
		expect(fireOnMachine([flying], [], open, DEATH, cover(open)).damage).toBeGreaterThan(0);
	});

	it('a shell bursting on the far side of the wall misses a kneeling machine', () => {
		const shell = { x: WALL.x0 - 1, y: 6, z: 0 };
		const near = { x: WALL.x1 + 4, y: defaultCoverTuning.footHeight, z: 0 };
		expect(fireOnMachine([], [shell], near, DEATH).damage).toBeGreaterThan(0);
		expect(fireOnMachine([], [shell], near, DEATH, cover(near)).damage).toBe(0);
	});
});

describe('the rules AI loses sight of a kneeling machine behind cover (#689)', () => {
	const quarry = (position: { x: number; y: number; z: number }) => ({
		position,
		afoot: false
	});
	it('sees it standing, not kneeling', () => {
		expect(sees(roam, eye, facing, quarry(standing))).toBe(true);
		expect(sees(roam, eye, facing, quarry(kneeling))).toBe(false);
	});
});

describe('the learned mind loses sight of a kneeling machine behind cover (#689)', () => {
	// A Regult on the street where the eye is, its pod toward the wall.
	const regult = createBody(eye.x, 13, eye.z, Math.PI / 2);
	const machine = (position: { x: number; y: number; z: number }) =>
		actorsOf({ position, afoot: false, forward: { x: -1, y: 0, z: 0 } });
	it('sees it standing, not kneeling', () => {
		expect(look(regult, minds, machine(standing), []).saw).not.toBeNull();
		expect(look(regult, minds, machine(kneeling), []).saw).toBeNull();
	});
	it('has it on target standing, not kneeling', () => {
		expect(onTarget(regult, minds, machine(standing)[0]!)).toBe(true);
		expect(onTarget(regult, minds, machine(kneeling)[0]!)).toBe(false);
	});
});
