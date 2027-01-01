import { describe, expect, it } from 'vitest';
import { groundTop } from '../city/ground';
import { footprintOf } from '../city/ruin';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { code, hands } from '../players/hands.checks';
import { stepRun, type RunStep } from '../run';
import {
	BEAM_SCORCH_CAP,
	beamScorchLook,
	burnOf,
	FLASH,
	groundIn,
	layBeamScorch,
	type BeamScorch
} from './beamScorch';
import type { BeamLine } from './enforcerBeam';
import { enforcerPose, type EnforcerStage } from './enforcerPose';
import { landTop } from './land';
import { dataOf, townOf } from './scout.checks';

const { sim } = townOf(5);
const { layout } = sim;
const rules = buildCityRules(dataOf(5), code, { sim });
const NONE = hands({});

/** The first beam of a stage, played through `stepRun`. */
function firstBeam(off: number, where: EnforcerStage['where']): BeamLine {
	const start = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	let run = enforcerPose(start, rules, { kind: 'enforcer', off, where });
	for (let k = 0; k < 600; k++) {
		const step: RunStep = stepRun(run, NONE, rules);
		const beam = step.scouts?.heavy?.beam;
		if (beam) return beam;
		run = step.run;
	}
	throw new Error(`no beam from ${off}, ${where}`);
}

/** The height of `rings` over (x, z): the highest that covers it; null for none. */
const over = (rings: ReturnType<typeof groundIn>, x: number, z: number): number | null => {
	const all = layers(rings, x, z);
	return all.length ? Math.max(...all) : null;
};

/** The height of every one of `rings` over (x, z). */
function layers(rings: ReturnType<typeof groundIn>, x: number, z: number): number[] {
	const out: number[] = [];
	for (const ring of rings)
		for (let i = 1; i + 1 < ring.length; i++) {
			const [a, b, c] = [ring[0]!, ring[i]!, ring[i + 1]!];
			const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
			if (Math.abs(area) < 1e-9) continue;
			const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area;
			const v = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
			if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
			const y = a.y + (b.y - a.y) * u + (c.y - a.y) * v;
			out.push(y);
			break;
		}
	return out;
}

describe("what the Enforcer's beam burns into the ground (#4290)", () => {
	it('is centred where the beam comes down, and wider the flatter it comes', () => {
		const sizes = [20, 45, 70].map((off) => {
			const beam = firstBeam(off, 'street');
			const burn = burnOf(layout, beam)!;
			expect(burn.at.x).toBeCloseTo(beam.to.x);
			expect(burn.at.z).toBeCloseTo(beam.to.z);
			return burn.radius;
		});
		expect(sizes[0]).toBeGreaterThan(FLASH);
		expect(sizes[1]).toBeGreaterThan(sizes[0]!);
		expect(sizes[2]).toBeGreaterThan(sizes[1]!);
		expect(sizes[2]).toBeLessThan(10);
	});

	it('is nothing where the beam ends on a house, a car or the open air', () => {
		const house = firstBeam(40, 'house');
		expect(house.building).toBeDefined();
		expect(burnOf(layout, house)).toBeNull();
		const beam = firstBeam(45, 'street');
		const up = { ...beam.to, y: beam.to.y + 1.4 };
		expect(burnOf(layout, { from: beam.from, to: up })).toBeNull();
	});

	it("lies along a dune's side, never over it or under it", () => {
		const burn = burnOf(layout, firstBeam(45, 'dune'))!;
		expect(burn.at.y).toBeGreaterThan(0.4);
		const rings = groundIn(layout, burn.at, burn.radius);
		const heights: number[] = [];
		for (let i = -9; i <= 9; i++)
			for (let k = -9; k <= 9; k++) {
				const [x, z] = [burn.at.x + (i / 9.5) * burn.radius, burn.at.z + (k / 9.5) * burn.radius];
				const y = over(rings, x, z);
				expect(y, `${i}, ${k}`).not.toBeNull();
				expect(Math.abs(y! - landTop(layout, x, z)), `${i}, ${k}`).toBeLessThan(0.002);
				heights.push(y!);
			}
		// A real slope: the ground under it is anything but level.
		expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.3);
	});

	it('never lies on itself, where dunes or rubble meet the flat and each other', () => {
		const twice: string[] = [];
		for (const kind of ['dune', 'heap', 'plinth'] as const)
			for (const { box: b } of layout.land!.filter((m) => m.kind === kind).slice(0, 12)) {
				const x = b.center.x + b.half.x * 0.9;
				const at = { x, y: groundTop(layout, x, b.center.z), z: b.center.z };
				const rings = groundIn(layout, at, 6);
				for (let i = 0; i < 200; i++) {
					const [px, pz] = [at.x + 5.9 * Math.sin(i * 2.4), at.z + 5.9 * Math.cos(i * 1.7)];
					if (layers(rings, px, pz).length > 1) twice.push(`${kind} ${px}, ${pz}`);
				}
			}
		expect(twice).toEqual([]);
	});

	it("covers the ground beside a house and leaves the house's floor out", () => {
		const r = footprintOf(layout.buildings[0]!);
		const z = (r.z0 + r.z1) / 2;
		const at = { x: r.x0 - 2, y: groundTop(layout, r.x0 - 2, z), z };
		const rings = groundIn(layout, at, 6);
		expect(over(rings, at.x, z)).not.toBeNull();
		expect(over(rings, r.x0 + 1, z)).toBeNull();
	});

	it('is burnt once by one beam, glows while it is on, then stays for good', () => {
		const marks: BeamScorch[] = [];
		const burn = { at: { x: 0, y: 0, z: 0 }, radius: 6 };
		for (let t = 0; t <= 2.2; t += 0.1) layBeamScorch(marks, 12, burn, t);
		expect(marks).toHaveLength(1);
		expect(beamScorchLook(marks[0]!, 2.2).age).toBeLessThan(1);
		const later = beamScorchLook(marks[0]!, 3600);
		expect(later.fade).toBe(1);
		expect(later.age).toBeGreaterThan(3000);
		// A second beam there burns the same one again, already spread.
		expect(layBeamScorch(marks, 12, burn, 3600)).toBeNull();
		expect(beamScorchLook(marks[0]!, 3600).age).toBeGreaterThan(0.5);
	});

	it('keeps so many, and fades the oldest out past that', () => {
		for (const keep of Object.values(BEAM_SCORCH_CAP)) {
			const marks: BeamScorch[] = [];
			for (let k = 0; k < 40; k++) {
				layBeamScorch(marks, keep, { at: { x: k * 30, y: 0, z: 0 }, radius: 6 }, k);
				expect(marks.length).toBeLessThanOrEqual(keep + 1);
				expect(marks.filter((m) => m.retired === Infinity).length).toBeLessThanOrEqual(keep);
			}
			expect(beamScorchLook(marks[0]!, 40).fade).toBeLessThan(1);
			expect(beamScorchLook(marks[0]!, 60).fade).toBe(0);
		}
	});
});
