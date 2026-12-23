/**
 * The GU-11's brass and a building that comes down (#2721): what lay on its
 * roof goes down with it, and new brass over the wreck falls to the wreck,
 * through the floor lookup main.ts hands `stepCasings`.
 */
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { cityLayout } from '../city/layout';
import { pileRectAt, RUIN, Ruins, rubbleShape, sinkPose } from '../city/ruin';
import { wallPoint } from '../city/ruinPose';
import { roofOrGroundUnder } from '../city/surface';
import type { Vec3 } from '../math';
import { CASING, createCasingPool, ejectCasing, stepCasings, type CasingStrike } from './casings';

const DT = 1 / 60;
const layout = cityLayout(5);
const plain = layout.buildings.flatMap((b, id) =>
	b.parts.length === 1 && b.parts[0]!.shape === 'box' && !b.depot && !b.prefab ? [id] : []
);
const part = (id: number) => layout.buildings[id]!.parts[0]!;
const tall = (id: number) => part(id).y1 - part(id).y0;
const middle = (id: number, y: number): Vec3 => {
	const p = part(id);
	return { x: (p.x0 + p.x1) / 2, y, z: (p.z0 + p.z1) / 2 };
};

/** The city's buildings on the run's clock, and the brass over them as main.ts steps it. */
function city() {
	const ruins = new Ruins(layout, { floor: false });
	const pool = createCasingPool(CASING.cap.desktop);
	const random = seeded(2721);
	const strikes: CasingStrike[] = [];
	let now = 0;
	const fallT = (id: number) => ruins.collapseClock(id, now).fallT;
	const floorAt = (x: number, z: number, y: number) =>
		roofOrGroundUnder(layout, { x, y, z }, fallT);
	return {
		ruins,
		fallT,
		strikes,
		brass: () => pool.casings.filter((c) => c.live),
		eject(port: Vec3, n: number) {
			const floorY = floorAt(port.x, port.z, port.y);
			for (let i = 0; i < n; i++) ejectCasing(pool, port, { x: 1, y: 0, z: 0 }, floorY, random);
		},
		/** `s` seconds on, `each` called after every frame. */
		on(s: number, each: () => void = () => {}) {
			for (let i = 0; i < Math.round(s / DT); i++) {
				now += DT;
				ruins.step(now);
				stepCasings(pool, DT, strikes, floorAt, ruins.fallenIds().length > 0);
				each();
			}
		},
		/** Finishes `id` off: it rumbles, then falls RUIN.rumbleS later. */
		finish(id: number) {
			ruins.hit('dumbfire', wallPoint(layout, id)!, now, 1, 0, 1000);
		}
	};
}

/** The pile's surface under (x, z), read off its rings from the crest down. */
function pileTop(id: number, x: number, z: number): number {
	const shape = rubbleShape(layout, id);
	for (let k = 1; k > 0; k -= 0.01) {
		const r = pileRectAt(shape, k);
		if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return shape.ground + shape.height * k;
	}
	return shape.ground;
}

describe('the GU-11 brass on a building that falls (#2721)', () => {
	const id = plain.find((k) => tall(k) > 18 && tall(k) < 24)!;
	const roof = part(id).y1;

	it('rides its roof down onto the wreck, and none is left in the air', () => {
		const c = city();
		c.eject(middle(id, roof + 8), 20);
		c.on(5);
		expect(c.brass()).toHaveLength(20);
		for (const b of c.brass()) {
			expect(b.resting).toBe(true);
			expect(b.y).toBeCloseTo(roof + CASING.radius);
		}
		c.finish(id);
		c.on(RUIN.rumbleS + RUIN.sinkS + 2);
		expect(c.ruins.fallen(id)).toBe(true);
		expect(c.brass()).toHaveLength(20);
		for (const b of c.brass()) {
			expect(b.y).toBeLessThanOrEqual(pileTop(id, b.x, b.z) + CASING.radius + 0.1);
			expect(b.y).toBeGreaterThan(rubbleShape(layout, id).ground);
		}
	});

	it('goes down with the roof, never up, and strikes nothing as it rides', () => {
		const c = city();
		c.eject(middle(id, roof + 8), 20);
		c.on(5);
		c.finish(id);
		c.on(RUIN.rumbleS);
		const heard = c.strikes.length;
		const { seed, ground, height } = rubbleShape(layout, id);
		const last = new Map(c.brass().map((b) => [b, b.y]));
		let below = 0;
		c.on(RUIN.sinkS, () => {
			const t = c.fallT(id);
			// Its roof now, or the top of the pile once that is lower.
			const top =
				t === null ? roof : Math.max(ground + height, roof - sinkPose(t, tall(id), seed).drop);
			for (const b of c.brass()) {
				expect(b.y).toBeLessThanOrEqual(top + CASING.radius + 0.1);
				expect(b.y).toBeLessThanOrEqual(last.get(b)! + 1e-9);
				last.set(b, b.y);
				if (b.y < roof - 1) below++;
			}
		});
		expect(below).toBeGreaterThan(0);
		expect(c.strikes).toHaveLength(heard);
	});

	it('looks for the floor of lying brass only while a building is down', () => {
		const pool = createCasingPool(4);
		let looks = 0;
		const floorAt = () => (looks++, 0);
		ejectCasing(pool, { x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 0, seeded(1));
		for (let i = 0; i < 300; i++) stepCasings(pool, DT, [], floorAt);
		expect(pool.casings.find((c) => c.live)!.resting).toBe(true);
		looks = 0;
		stepCasings(pool, DT, [], floorAt);
		expect(looks).toBe(0);
		stepCasings(pool, DT, [], floorAt, true);
		expect(looks).toBe(1);
	});

	it('new brass over the wreck of a low building falls to the wreck', () => {
		// The pod of a Battloid stood on a wreck is about PORT over it: a wing no
		// taller than that is where the brass used to stop in the air.
		const PORT = 9;
		const wings = layout.buildings.flatMap((b, id) =>
			b.depot ? [] : b.parts.filter((p) => p.y0 < 1).map((p) => ({ id, p }))
		);
		const { id: low, p: wing } = wings.find(({ id, p }) => {
			const s = rubbleShape(layout, id);
			const top = s.ground + s.height * RUIN.craftShare;
			return p.y1 > s.ground + s.height + 1 && p.y1 < top + PORT;
		})!;
		const c = city();
		c.finish(low);
		c.on(RUIN.rumbleS + RUIN.sinkS + 1);
		expect(c.ruins.fallen(low)).toBe(true);
		const wreck = rubbleShape(layout, low);
		const port = {
			x: (wing.x0 + wing.x1) / 2,
			y: wreck.ground + wreck.height * RUIN.craftShare + PORT,
			z: (wing.z0 + wing.z1) / 2
		};
		c.eject(port, 20);
		c.on(5);
		expect(c.brass()).toHaveLength(20);
		for (const b of c.brass())
			expect(b.y).toBeLessThanOrEqual(pileTop(low, b.x, b.z) + CASING.radius + 0.1);
	});
});
