import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { cityProxies } from '../city/biome';
import { cityLayout } from '../city/layout';
import { createHealth } from '../combat/damage';
import { DEATH, fireKillsPilot, fireOnMachine } from '../death/death';
import { STEP_MS } from '../loop';
import { rotateVector, type Vec3 } from '../math';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { AIM_CONE, aimedOver, coneAt, inCone, missScale, overPilot } from './aimCone';
import { cityRoam } from './cityRoam';
import type { Lead } from './lead';
import { roamWorld, startRoam, stepRoam, type Quarry } from './roam';

const layout = cityLayout(7);
const live = cityRoam(roamWorld(layout, cityProxies(layout)), CITY_BEHAVIOUR, '')!;
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const DEG = Math.PI / 180;

/** The angle on plan between two directions, degrees. */
const between = (a: Vec3, b: Vec3) =>
	Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)) / DEG;
const from = (a: Vec3, b: Vec3): Vec3 => ({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z });

/**
 * A foe of `role` hunting a quarry that keeps `d` m down the boulevard from it,
 * over `seconds`. Its rounds at a building (the boss's siege) are not counted.
 */
function hunt(
	role: Role,
	d: number,
	afoot: boolean,
	sway: number,
	seed: number,
	seconds = 14,
	high = 9
) {
	const at = { x: 200, y: role === 'boss' ? 48 : REGULT.stand, z: boulevard };
	let l: Lead = startRoam(
		{
			travelled: 0,
			position: at,
			before: at,
			orientation: lookRotation({ x: -1, y: 0, z: 0 }),
			moving: false,
			health: createHealth('heavy'),
			role,
			...(role === 'boss'
				? {}
				: { walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 5000 } })
		},
		live,
		seed
	);
	let turned = 0;
	let wide = 0;
	let rounds = 0;
	let hits = 0;
	for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
		// Across the street and back, at up to `sway` m/s.
		const z = boulevard + 10 * Math.sin((k * STEP_MS * sway) / 10000);
		const position = { x: l.position.x - d, y: afoot ? 0 : high, z };
		const quarry: Quarry = {
			position,
			afoot,
			forward: afoot ? null : { x: 1, y: 0, z: 0 },
			noise: [{ at: position, reach: 300 }]
		};
		const step = stepRoam(l, live, quarry, STEP_MS);
		l = step.lead;
		const pulses = step.shots.filter((s) => s.kind === 'pulse');
		if (l.roam!.target >= 0 || !pulses.length) continue;
		const facing = rotateVector(l.orientation, { x: 0, y: 0, z: 1 });
		turned = Math.max(turned, between(facing, from(l.position, position)));
		for (const s of pulses) {
			rounds++;
			// Where it is aimed, from the foe's middle, as the cone is.
			wide = Math.max(wide, between(from(l.position, s.to), from(l.position, position)));
			if (
				afoot
					? fireKillsPilot([s], [], position, DEATH)
					: fireOnMachine([s], [], position, DEATH).damage > 0
			)
				hits++;
		}
	}
	return { turned, wide, rounds, hits };
}

describe('a foe faces you through its shot (#3018)', () => {
	const RANGES = [
		{ d: 9, afoot: true },
		{ d: 14, afoot: true },
		{ d: 25, afoot: false },
		{ d: 40, afoot: false },
		{ d: 60, afoot: false },
		{ d: 110, afoot: false },
		{ d: 170, afoot: false }
	];
	for (const role of ['tactical', 'officer', 'siege', 'boss'] as const)
		for (const { d, afoot } of RANGES)
			for (const sway of [0, 12])
				it(`${role}, ${afoot ? 'a pilot' : 'the machine'} ${d} m off, ${sway ? 'moving' : 'still'}`, () => {
					let rounds = 0;
					let misses = 0;
					for (const seed of [0, 1, 2]) {
						const out = hunt(role, d, afoot, sway, seed);
						rounds += out.rounds;
						misses += out.rounds - out.hits;
						expect(out.turned).toBeLessThan(d < 40 ? 18 : 21);
						expect(out.wide).toBeLessThan(d < 20 ? 10 : 17);
					}
					expect(rounds).toBeGreaterThan(5);
					// Still a fair fight, at any range: it can miss.
					expect(misses).toBeGreaterThan(0);
				});

	for (const role of ['tactical', 'officer'] as const)
		it(`${role} opens wide of a machine high over it, and still faces it`, () => {
			const out = hunt(role, 15, false, 0, 0, 14, 100);
			expect(out.rounds).toBeGreaterThan(5);
			expect(out.rounds - out.hits).toBeGreaterThan(out.rounds * 0.2);
			expect(out.turned).toBeLessThan(18);
		});

	// Up or down a line steeper than about 45 degrees, up close (#3062). The boss hunts from 80 m up.
	const STEEP = [
		{ role: 'boss', d: 25, high: 50 },
		{ role: 'tactical', d: 15, high: 30 },
		{ role: 'officer', d: 15, high: 30 }
	] as const;
	for (const { role, d, high } of STEEP)
		for (const sway of [0, 12])
			it(`${role} opens wide of a machine ${d} m off at y = ${high}, ${sway ? 'moving' : 'still'} (#3062)`, () => {
				for (const seed of [0, 1, 2]) {
					const out = hunt(role, d, false, sway, seed, 14, high);
					expect(out.rounds).toBeGreaterThan(5);
					expect(out.rounds - out.hits).toBeGreaterThan(out.rounds * 0.1);
					expect(out.turned).toBeLessThan(18);
				}
			});
});

describe('the cone a foe aims in (#3018)', () => {
	const eye = { x: 0, y: 13, z: 0 };
	const off = (p: Vec3) => between({ x: 0, y: 0, z: 1 }, p) * DEG;

	it('narrows as the range closes, and its misses shrink with it', () => {
		expect(coneAt(10)).toBeCloseTo(AIM_CONE.narrow);
		expect(coneAt(60)).toBeGreaterThan(coneAt(30));
		expect(coneAt(400)).toBeCloseTo(AIM_CONE.wide);
		expect(missScale(30)).toBeCloseTo(0.5);
		expect(missScale(200)).toBe(1);
	});

	it('brings in a line beside or behind the foe, on the side it was thrown to', () => {
		for (const d of [9, 14, 40, 110])
			for (const x of [-40, -5, 5, 40])
				for (const z of [-20, 0, d]) {
					const p = inCone({ x, y: 2, z }, { x: 0, y: 0, z: d }, eye);
					expect(off(p)).toBeLessThanOrEqual(coneAt(d) + 1e-9);
					expect(Math.sign(p.x)).toBe(Math.sign(x));
					expect(p.z).toBeGreaterThan(0);
					expect(p.y).toBe(2);
				}
	});

	it('with no room to land short of one at its feet, a round lands as far past', () => {
		const p = inCone({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 5 }, eye);
		expect(p.z).toBeCloseTo(9);
		expect(missScale(2)).toBe(missScale(AIM_CONE.near));
	});

	it('clears a machine by the same metres across the line of fire, however steep (#3062)', () => {
		for (const y of [-60, -30, -4, 0, 20, 40, 90])
			for (const d of [15, 25, 40])
				for (const share of [0.65, 1, 1.4]) {
					const aim = aimedOver(eye, { x: 0, y: eye.y + y, z: d }, d * share, 10) - eye.y;
					// How far the quarry lies off the line from the gun through the point aimed at.
					const clear = Math.abs(aim * d - y * d * share) / Math.hypot(d * share, aim);
					expect(clear).toBeCloseTo(10);
				}
		// One at its muzzles: nothing clears it, and the line stays a line.
		for (const y of [-6, 0, 6]) {
			const aim = aimedOver(eye, { x: 0, y: eye.y + y, z: 3 }, 3, 10) - eye.y;
			expect(Math.abs(aim)).toBeLessThanOrEqual(3 * Math.tan(AIM_CONE.steep) + 1e-9);
		}
	});

	it('leaves a line inside it alone, and keeps out of `nearest`', () => {
		const line = { x: 4, y: 2, z: 95 };
		const quarry = { x: 0, y: 0, z: 100 };
		expect(inCone(line, quarry, eye)).toBe(line);
		for (const d of [5, 9, 14, 40]) {
			const p = inCone({ x: 0.5, y: 0, z: d }, { x: 0, y: 0, z: d }, eye, 3.5);
			expect(Math.hypot(p.x, p.z - d)).toBeCloseTo(3.5);
			expect(off(p)).toBeLessThanOrEqual(coneAt(d));
		}
	});

	it('a burst laid wide of an elevated pilot clears them past footRadius; one meant for them is left alone (#3637)', () => {
		expect(AIM_CONE.pilot).toBeGreaterThan(DEATH.footRadius);
		expect(AIM_CONE.onPilot).toBe(DEATH.footRadius);
		expect(overPilot(26, 36)).toBe(AIM_CONE.pilot);
		// Up close the miss shrinks to its share, and still counts as wide.
		expect(overPilot(6, 5)).toBe(AIM_CONE.pilot);
		expect(overPilot(1, 100)).toBe(0);
		expect(overPilot(-4, 100)).toBe(0);
	});
});
