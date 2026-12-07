import { describe, expect, it } from 'vitest';
import { CRAFTS, INTRUDER_CRAFT, PLAYER_CRAFT, type CraftId } from './craft';
import type { Nozzle } from './exhaust/nozzles';
import { DIAMOND_SLOTS } from './exhaust/plume';
import { rotateVector, type Vec3 } from './math';

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a: Vec3) => Math.sqrt(dot(a, a));

function mirrored(list: readonly Nozzle[]) {
	for (const n of list) {
		const twin = list.find(
			(m) =>
				m !== n &&
				m.group === n.group &&
				Math.abs(m.position.x + n.position.x) < 1e-9 &&
				m.position.y === n.position.y &&
				m.position.z === n.position.z
		);
		expect(twin, `mirror of ${JSON.stringify(n.position)}`).toBeDefined();
	}
}

const IDS = Object.keys(CRAFTS) as CraftId[];
/** A nozzle as it flies: through the craft's alignment into the flight frame. */
const flown = (id: CraftId, v: Vec3) => rotateVector(CRAFTS[id].alignment, v);

it('flies the player and the intruder from the table', () => {
	expect(IDS).toContain(PLAYER_CRAFT);
	expect(IDS).toContain(INTRUDER_CRAFT);
});

describe.each(IDS)('%s', (id) => {
	const craft = CRAFTS[id];
	const list = craft.nozzles;

	it('has nozzles, a model and a plume with every colour', () => {
		expect(list.length).toBeGreaterThan(0);
		expect(craft.model).toMatch(/^[a-z0-9]+$/);
		for (const rgb of [craft.plume.core, craft.plume.edge, craft.plume.diamond]) {
			expect(rgb).toHaveLength(3);
			for (const c of rgb) expect(c).toBeGreaterThanOrEqual(0);
		}
		expect(craft.plume.diamonds).toBeLessThanOrEqual(DIAMOND_SLOTS);
	});

	it('turns the model by a unit quaternion', () => {
		const { x, y, z, w } = craft.alignment;
		expect(Math.hypot(x, y, z, w)).toBeCloseTo(1, 12);
	});

	it('point along unit directions with a positive radius', () => {
		for (const n of list) {
			expect(length(n.direction)).toBeCloseTo(1, 9);
			expect(n.radius).toBeGreaterThan(0);
		}
	});

	it('come in left-right pairs', () => mirrored(list));
});

describe('Veritech nozzles (measured off public/assets/vermillion; checked in flight: nose +Z)', () => {
	const nozzles = CRAFTS.veritech.nozzles;

	it('puts the two main engines at the tail, firing aft', () => {
		const main = nozzles.filter((n) => n.group === 'main');
		expect(main).toHaveLength(2);
		for (const n of main) {
			// The model is 14.23 m long and centred, so the tail is at z = -7.1.
			expect(flown('veritech', n.position).z).toBeLessThan(-6.5);
			expect(flown('veritech', n.direction).z).toBeCloseTo(-1);
		}
	});

	it('lights the FAST pack boosters only as boost nozzles, ahead of the tail', () => {
		const boost = nozzles.filter((n) => n.group === 'boost');
		expect(boost).toHaveLength(2);
		for (const n of boost) {
			expect(flown('veritech', n.position).z).toBeGreaterThan(-4);
			expect(n.position.y).toBeGreaterThan(1);
		}
	});

	it('turns half round exactly, so the flight frame is the measured one negated', () => {
		for (const n of nozzles) {
			const p = flown('veritech', n.position);
			expect([p.x, p.y, p.z]).toEqual([-n.position.x, n.position.y, -n.position.z]);
		}
	});
});

describe('Female Power Armor nozzles (measured off public/assets/meltrandi, upright, facing +Z)', () => {
	const nozzles = CRAFTS.quadrono.nozzles;

	it('has two main backpack nozzles behind the torso', () => {
		const main = nozzles.filter((n) => n.group === 'main');
		expect(main).toHaveLength(2);
		for (const n of main) expect(n.position.z).toBeLessThan(-3);
	});

	it('fires every nozzle mostly backward once pitched into flight', () => {
		for (const n of nozzles) expect(flown('quadrono', n.direction).z).toBeLessThan(-0.7);
	});

	it('puts the leg verniers at the feet', () => {
		const legs = nozzles.filter((n) => n.group === 'vernier');
		expect(legs).toHaveLength(2);
		for (const n of legs) expect(n.position.y).toBeLessThan(-7.5);
	});
});
