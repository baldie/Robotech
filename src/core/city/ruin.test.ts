import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { cityProxies } from './biome';
import {
	collapseBoxes,
	footprintOf,
	pickRuins,
	restoreBoxes,
	rubbleShape,
	RUIN,
	Ruins,
	terraceBoxes,
	toughness,
	volumeOf,
	wallSpots
} from './ruin';
import { createInteriorStream } from './stream';
import { createFootWorld } from '../onfoot/world';

const layout = macrossCity(5);
const heights = layout.buildings.map((b) => Math.max(...b.parts.map((p) => p.y1)));
const smallest = layout.buildings.reduce((a, b) => (volumeOf(b) < volumeOf(a) ? b : a));
const biggest = layout.buildings.reduce((a, b) => (volumeOf(b) > volumeOf(a) ? b : a));
const id = (b: (typeof layout.buildings)[number]) => layout.buildings.indexOf(b);

/** A point a metre off a building's first wall, half way up its first part. */
function onWall(i: number) {
	const p = layout.buildings[i]!.parts[0]!;
	return { x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2, z: p.z0 - 0.5 };
}

describe('building toughness (#454)', () => {
	it('scales with size: a shop falls to a few missiles, a tower takes a long effort', () => {
		expect(toughness(smallest)).toBeLessThanOrEqual(4 * RUIN.damage.missile);
		expect(toughness(biggest)).toBeGreaterThan(15 * RUIN.damage.missile);
		expect(toughness(biggest)).toBeGreaterThan(5 * toughness(smallest));
		expect(heights.length).toBe(layout.buildings.length);
	});
});

describe('Ruins (#454)', () => {
	it('goes standing, wounded, rumbling, fallen, then the pile burns, smokes and goes quiet', () => {
		const ruins = new Ruins(layout);
		const i = id(smallest);
		const at = onWall(i);
		expect(ruins.stage(i)).toBe('standing');
		const max = ruins.max[i]!;
		const rounds = Math.ceil(max * (1 - RUIN.wounded));
		for (let k = 0; k < rounds; k++) ruins.hit('round', at, 0);
		expect(ruins.step(0)).toEqual([{ kind: 'wounded', building: i }]);
		expect(ruins.stage(i)).toBe('wounded');
		for (let k = 0; k < max; k++) ruins.hit('round', at, 1);
		expect(ruins.step(1)).toEqual([{ kind: 'rumble', building: i }]);
		expect(ruins.stage(i)).toBe('rumbling');
		expect(ruins.standing(i)).toBe(false);
		// Every building rumbles the same time before it falls.
		expect(ruins.step(1 + RUIN.rumbleS - 0.01)).toEqual([]);
		expect(ruins.step(1 + RUIN.rumbleS)).toEqual([{ kind: 'fall', building: i }]);
		expect(ruins.fallen(i)).toBe(true);
		const fell = 1 + RUIN.rumbleS;
		expect(ruins.phase(i, fell + 1)).toBe('burning');
		expect(ruins.phase(i, fell + RUIN.burnS + 1)).toBe('smoking');
		expect(ruins.phase(i, fell + RUIN.smokeS + 1)).toBe('quiet');
		// Stays down: more fire does nothing.
		ruins.hit('missile', at, 200);
		expect(ruins.step(201)).toEqual([]);
		expect(ruins.health(i)).toEqual({ hp: 0, max, stage: 'fallen' });
		ruins.reset();
		expect(ruins.health(i)).toEqual({ hp: max, max, stage: 'standing' });
	});

	it('lands a round after its flight, and only on what it hits', () => {
		const ruins = new Ruins(layout);
		const i = id(smallest);
		expect(ruins.hit('round', onWall(i), 0, 1, 0.2)).toEqual([i]);
		ruins.step(0.1);
		expect(ruins.health(i).hp).toBe(ruins.max[i]);
		ruins.step(0.2);
		expect(ruins.health(i).hp).toBe(ruins.max[i]! - RUIN.damage.round);
		// Out in the middle of nowhere: nothing.
		expect(ruins.hit('round', { x: -1e5, y: 5, z: -1e5 }, 0)).toEqual([]);
	});

	it('lets a dumbfire harm every building in reach, the nearest most', () => {
		const ruins = new Ruins(layout);
		const i = id(biggest);
		const at = onWall(i);
		const harmed = ruins.hit('dumbfire', at, 0);
		expect(harmed.length).toBeGreaterThan(3);
		ruins.step(0);
		const lost = harmed.map((b) => ruins.max[b]! - ruins.health(b).hp);
		expect(lost[0]).toBe(Math.min(RUIN.damage.dumbfire, ruins.max[harmed[0]!]!));
		expect(Math.min(...lost)).toBeLessThan(lost[0]!);
	});

	it('is off unless Options turns it on', () => {
		expect(pickRuins('')).toBe(false);
		expect(pickRuins('?buildings=on')).toBe(true);
	});
});

describe('the rubble (#454)', () => {
	it('lies on its own footprint, low, its fires on the pile, the same every time', () => {
		layout.buildings.forEach((b, i) => {
			const s = rubbleShape(layout, i);
			const f = footprintOf(b);
			expect(s.foot).toEqual(f);
			expect(s.height).toBeGreaterThan(2);
			expect(s.height).toBeLessThan(RUIN.pile[1] * 1.2);
			expect(s.crest.x - s.crest.hx).toBeGreaterThanOrEqual(f.x0 - 1e-6);
			expect(s.crest.x + s.crest.hx).toBeLessThanOrEqual(f.x1 + 1e-6);
			for (const p of s.fires) expect(p.y).toBeLessThanOrEqual(s.ground + s.height);
			expect(rubbleShape(layout, i)).toEqual(s);
		});
		// Two wrecks are not one shape.
		expect(rubbleShape(layout, 0).crest).not.toEqual(rubbleShape(layout, 1).crest);
	});

	it('gives the pilot terraces under their step-up, all the way to the crest', () => {
		const s = rubbleShape(layout, 3);
		const t = terraceBoxes(s);
		for (let k = 1; k < t.length; k++) {
			const rise = t[k]!.center.y + t[k]!.half.y - (t[k - 1]!.center.y + t[k - 1]!.half.y);
			expect(rise).toBeLessThan(0.45);
		}
		expect(t.at(-1)!.center.y + t.at(-1)!.half.y).toBeCloseTo(s.ground + s.height, 6);
	});

	it('brings the building’s collision down to the pile in place, and puts it back', () => {
		const boxes = cityProxies(layout);
		const i = 2;
		const before = JSON.stringify(boxes);
		const was = collapseBoxes(layout, boxes, i, rubbleShape(layout, i));
		expect(was).toHaveLength(layout.buildings[i]!.parts.length);
		for (const w of was) expect(w.box.center.y + w.box.half.y).toBeLessThan(RUIN.pile[1] * 1.2 + 5);
		restoreBoxes(was);
		expect(JSON.stringify(boxes)).toBe(before);
	});

	it('puts its smoke and dust just off its walls', () => {
		const spots = wallSpots(layout, 4, 20, 0.2, 1, 0.6);
		const f = footprintOf(layout.buildings[4]!);
		for (const p of spots) {
			const out = Math.max(f.x0 - p.x, 0, p.x - f.x1, f.z0 - p.z, 0, p.z - f.z1);
			expect(out).toBeLessThanOrEqual(0.6 + 1e-6);
		}
	});
});

describe('a fallen building has no inside (#454)', () => {
	it('closes it in the stream: no doors, never built again, until a new run', () => {
		const stream = createInteriorStream(layout);
		const p = layout.buildings[0]!.lot;
		stream.focus((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2);
		while (stream.pending) stream.step(1000);
		expect(stream.has(0)).toBe(true);
		stream.close(0);
		expect(stream.has(0)).toBe(false);
		expect(
			stream.doorsNear((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, 200).some((d) => d.id === 0)
		).toBe(false);
		stream.focus((p.x0 + p.x1) / 2 + 1, (p.z0 + p.z1) / 2);
		while (stream.pending) stream.step(1000);
		expect(stream.has(0)).toBe(false);
		stream.reopen();
		expect(stream.isClosed(0)).toBe(false);
	});

	it('wrecks a badly hurt building’s offices, and the pilot runs into the wreck (#531)', () => {
		const world = createFootWorld(layout, cityProxies(layout), { offices: true });
		const p = layout.buildings[0]!.parts[0]!;
		const x = (p.x0 + p.x1) / 2,
			z = (p.z0 + p.z1) / 2;
		const boxes = () =>
			world
				.near(x, z, 30, 0.3, 2)
				.map((b) => `${b.center.x.toFixed(3)},${b.center.y.toFixed(3)},${b.center.z.toFixed(3)}`)
				.sort()
				.join(';');
		const whole = boxes();
		expect(world.interiors.isWrecked(0)).toBe(false);
		world.interiors.wreck(0);
		expect(world.interiors.isWrecked(0)).toBe(true);
		expect(boxes()).not.toBe(whole);
		world.interiors.reopen();
		expect(world.interiors.isWrecked(0)).toBe(false);
		expect(boxes()).toBe(whole);
	});
});
