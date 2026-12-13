// Stepping off the city's real roofs and ledges (#1127), shared by two test
// files (#472):
//
//   fall.test.ts         a seeded sample of city 1's buildings, one side of each, in `npm run ci:fast`;
//   fall.sweep.test.ts   every part of every building of city 1, all four sides, in `npm test`,
//                        `npm run ci` and CI's `ci` job.
//
// For each part's top, the pilot steps off the middle of one of its sides
// into the air and falls through the foot world (onfoot/world: the street,
// the sidewalks, the setbacks, the awnings) to wherever it lands. The fall
// the step reports is the height it dropped, and it is MIA exactly when that
// is more than three storeys. A setback or a lower roof part way down breaks the
// fall, and is where it is measured to.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import type { CityLayout } from '../city/layout';
import { STEP_MS } from '../loop';
import { createPilot, PILOT, STAND_STILL, stepPilot, type Pilot } from './pilot';
import { FALL_DEATH, fatalFall } from './fall';
import { createFootWorld, type FootWorld } from './world';

/** The four ways off a part's top, on plan. */
const SIDES = [
	{ x: 1, z: 0 },
	{ x: -1, z: 0 },
	{ x: 0, z: 1 },
	{ x: 0, z: -1 }
] as const;

/** What one step off did. */
export interface StepOff {
	readonly label: string;
	/** Metres from where it stepped off to where it first landed. */
	readonly drop: number;
	/** The fall the pilot's step reported on that landing. */
	readonly fell: number | null;
}

/**
 * Off the middle of side `s` of the top of building `id`'s part `k`: the
 * pilot in the air just clear of it, moving out at a walk, stepped to its
 * first landing (null if it never lands in eight seconds).
 */
export function stepOff(
	world: FootWorld,
	city: CityLayout,
	id: number,
	k: number,
	s: number
): StepOff | null {
	const part = city.buildings[id]!.parts[k]!;
	const side = SIDES[s]!;
	const mid = { x: (part.x0 + part.x1) / 2, z: (part.z0 + part.z1) / 2 };
	const half = { x: (part.x1 - part.x0) / 2, z: (part.z1 - part.z0) / 2 };
	const off = PILOT.radius + 0.05;
	const start = {
		x: mid.x + side.x * (half.x + off),
		y: part.y1,
		z: mid.z + side.z * (half.z + off)
	};
	let pilot: Pilot = {
		...createPilot(start, Math.atan2(side.x, side.z)),
		vx: side.x * 1.5,
		vz: side.z * 1.5,
		grounded: false
	};
	const label = `b${id} part ${k} side ${s}`;
	for (let i = 0; i < (8 * 1000) / STEP_MS; i++) {
		const p = pilot.position;
		const boxes = world.near(p.x, p.z, 3, p.y - 3, p.y + PILOT.height + 3);
		const step = stepPilot(pilot, STAND_STILL, STEP_MS, PILOT, boxes);
		pilot = step.pilot;
		if (pilot.grounded) return { label, drop: start.y - pilot.position.y, fell: step.fell ?? null };
	}
	return null;
}

export interface FallChecks {
	readonly city: CityLayout;
	/** The buildings stepped off. */
	readonly ids: readonly number[];
	/** Which sides of each part's top (indices into the four), for each building. */
	readonly sides: (id: number, k: number) => readonly number[];
	/** Of each building's parts, only the top one (its roof), or every one (its setbacks too). */
	readonly parts: 'roof' | 'all';
	/** The test's time limit, ms. */
	readonly timeout?: number;
}

/** Registers the checks. */
export function fallChecks({ city, ids, sides, parts, timeout }: FallChecks) {
	it(
		'stepping off a real roof or ledge: the fall is the drop, and MIA exactly past three storeys',
		() => {
			const world = createFootWorld(city, cityProxies(city));
			const bad: string[] = [];
			let fatal = 0;
			let survived = 0;
			for (const id of ids) {
				const b = city.buildings[id]!;
				const ks = parts === 'roof' ? [b.parts.length - 1] : b.parts.map((_, k) => k);
				for (const k of ks)
					for (const s of sides(id, k)) {
						const off = stepOff(world, city, id, k, s);
						if (!off) {
							bad.push(`b${id} part ${k} side ${s}: never landed`);
							continue;
						}
						// A neighbour's wall or roof met at once is no fall.
						if (off.drop < 0.5) continue;
						const { label, drop, fell } = off;
						if (fell === null || Math.abs(fell - drop) > 0.05)
							bad.push(`${label}: dropped ${drop.toFixed(2)} m, fell ${fell?.toFixed(2)}`);
						const dead = fatalFall(fell, FALL_DEATH);
						if (dead !== drop > FALL_DEATH + 0.05 && Math.abs(drop - FALL_DEATH) > 0.05)
							bad.push(`${label}: dropped ${drop.toFixed(2)} m, ${dead ? 'MIA' : 'walked on'}`);
						if (dead) fatal++;
						else survived++;
					}
			}
			expect(bad.slice(0, 10)).toEqual([]);
			// The sample meets both: falls that kill and falls that do not.
			expect(fatal).toBeGreaterThan(0);
			expect(survived).toBeGreaterThan(0);
		},
		timeout
	);
}
