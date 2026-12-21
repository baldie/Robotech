import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { cityProxies } from './biome';
import {
	collapseBoxes,
	footprintOf,
	heightOf,
	HITS_KEPT,
	onBuilding,
	pickRuins,
	pileRectAt,
	restoreBoxes,
	rubbleShape,
	RUIN,
	Ruins,
	saveBoxes,
	sinkBoxes,
	sinkPose,
	terraceBoxes,
	toughness,
	volumeOf,
	wallSpots,
	type RuinEvent
} from './ruin';
import { createInteriorStream } from './stream';
import { createFootWorld } from '../onfoot/world';
import { VERITECH } from '../combat/damage';

/** #454's buildings, as these tests pin them: no last leg's floor, the rubble's old smoke (#1632). */
const TODAY = { floor: false, longSmoke: false } as const;
/** #454's own events: the damage stages and tremors are #1632's (ruinStages.test.ts). */
const core = (events: readonly RuinEvent[]) =>
	events.filter((e) => e.kind !== 'stage' && e.kind !== 'tremor');

// The grid city (#664's avenue off): onWall's picks below were made in it.
const layout = macrossCity(5, { avenue: false, hull: false });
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
	it('carries the wounding hit on its wounded event, past the first HITS_KEPT hits (#2386)', () => {
		const ruins = new Ruins(layout, TODAY);
		const i = id(smallest);
		const p = layout.buildings[i]!.parts[0]!;
		const a = onWall(i);
		const b = { x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2, z: p.z1 + 0.5 };
		// Face A first, past the first HITS_KEPT, all short of wounding it.
		for (let k = 0; k < HITS_KEPT + 4; k++) ruins.hit('round', a, 0);
		expect(core(ruins.step(0))).toEqual([]);
		// Then round to face B until it is wounded.
		let wounded: RuinEvent | undefined;
		for (let k = 1; k < 10_000 && !wounded; k++) {
			ruins.hit('round', b, k);
			wounded = ruins.step(k).find((e) => e.kind === 'wounded');
		}
		expect(wounded?.building).toBe(i);
		// The ceiling lights' list stays the first HITS_KEPT (#626), all on A...
		expect(ruins.hits(i).at(-1)).toEqual(a);
		// ...but the event names the hit that wounded it, on B.
		expect(wounded?.where).toEqual(b);
	});

	it('goes standing, wounded, rumbling, fallen, then the pile burns, smokes and goes quiet', () => {
		const ruins = new Ruins(layout, TODAY);
		const i = id(smallest);
		const at = onWall(i);
		expect(ruins.stage(i)).toBe('standing');
		// No collapse shake while it stands (#1869).
		expect(ruins.collapseClock(i, 0)).toEqual({ rumbleT: null, fallT: null });
		const max = ruins.max[i]!;
		const rounds = Math.ceil(max * (1 - RUIN.wounded));
		for (let k = 0; k < rounds; k++) ruins.hit('round', at, 0);
		expect(core(ruins.step(0))).toEqual([{ kind: 'wounded', building: i, where: at }]);
		expect(ruins.stage(i)).toBe('wounded');
		for (let k = 0; k < max; k++) ruins.hit('round', at, 1);
		expect(core(ruins.step(1))).toEqual([{ kind: 'rumble', building: i }]);
		expect(ruins.stage(i)).toBe('rumbling');
		expect(ruins.standing(i)).toBe(false);
		expect(ruins.collapseClock(i, 2)).toEqual({ rumbleT: 1, fallT: null });
		// Every building rumbles the same time before it falls.
		expect(core(ruins.step(1 + RUIN.rumbleS - 0.01))).toEqual([]);
		expect(ruins.step(1 + RUIN.rumbleS)).toEqual([{ kind: 'fall', building: i }]);
		expect(ruins.fallen(i)).toBe(true);
		const fell = 1 + RUIN.rumbleS;
		expect(ruins.phase(i, fell + 1)).toBe('burning');
		expect(ruins.phase(i, fell + RUIN.burnS + 1)).toBe('smoking');
		expect(ruins.phase(i, fell + RUIN.smokeS + 1)).toBe('quiet');
		// It sinks (#581), then is rubble: the same time for every building.
		expect(ruins.sinking(i, fell + 1)).toBeCloseTo(1, 6);
		expect(ruins.step(fell + RUIN.sinkS - 0.01)).toEqual([]);
		expect(ruins.step(fell + RUIN.sinkS)).toEqual([{ kind: 'settle', building: i }]);
		expect(ruins.sinking(i, fell + RUIN.sinkS + 1)).toBeNull();
		// The collapse shake's clock (#1869) counts on past the settle, for its fade.
		expect(ruins.collapseClock(i, fell + RUIN.sinkS + 0.25)).toEqual({
			rumbleT: null,
			fallT: RUIN.sinkS + 0.25
		});
		// Stays down: more fire does nothing.
		ruins.hit('missile', at, 200);
		expect(ruins.step(201)).toEqual([]);
		expect(ruins.health(i)).toMatchObject({ hp: 0, max, stage: 'fallen' });
		ruins.reset();
		expect(ruins.health(i)).toMatchObject({ hp: max, max, stage: 'standing' });
	});

	it('lands a round after its flight, and only on what it hits', () => {
		const ruins = new Ruins(layout, TODAY);
		const i = id(smallest);
		expect(ruins.hit('round', onWall(i), 0, 1, 0.2)).toEqual([i]);
		ruins.step(0.1);
		expect(ruins.health(i).hp).toBe(ruins.max[i]);
		ruins.step(0.2);
		expect(ruins.health(i).hp).toBe(ruins.max[i]! - RUIN.damage.round);
		// Out in the middle of nowhere: nothing.
		expect(ruins.hit('round', { x: -1e5, y: 5, z: -1e5 }, 0)).toEqual([]);
	});

	it("lands the Veritech's own round at 1/8 and its missile at 1/2 (#638)", () => {
		const ruins = new Ruins(layout, TODAY);
		const i = id(biggest);
		ruins.hit('round', onWall(i), 0, 1, 0, VERITECH.round);
		ruins.step(0);
		expect(ruins.health(i).hp).toBe(ruins.max[i]! - RUIN.damage.round / 8);
		const before = ruins.health(i).hp;
		ruins.hit('missile', onWall(i), 0, 1, 0, VERITECH.missile);
		ruins.step(0);
		expect(ruins.health(i).hp).toBe(before - RUIN.damage.missile / 2);
	});

	it('still brings a mid-size building down under sustained fire from the Veritech (#638)', () => {
		const sorted = layout.buildings.map((b) => toughness(b)).sort((a, b) => a - b);
		const median = sorted[Math.floor(sorted.length / 2)]!;
		const missiles = Math.ceil(median / (RUIN.damage.missile * VERITECH.missile));
		const rounds = Math.ceil(median / (RUIN.damage.round * VERITECH.round));
		// Two salvos of twelve, or under two minutes of the gun at 20 a second.
		expect(missiles).toBeLessThanOrEqual(24);
		expect(rounds / 20).toBeLessThan(120);
		const ruins = new Ruins(layout, TODAY);
		const i = layout.buildings.findIndex((b) => toughness(b) === median);
		for (let k = 0; k < rounds; k++) ruins.hit('round', onWall(i), 0, 1, 0, VERITECH.round);
		ruins.step(0);
		expect(ruins.health(i).hp).toBe(0);
	});

	it('lets a dumbfire harm every building in reach, the nearest most', () => {
		const ruins = new Ruins(layout, TODAY);
		const i = id(biggest);
		const at = onWall(i);
		const harmed = ruins.hit('dumbfire', at, 0);
		expect(harmed.length).toBeGreaterThan(3);
		ruins.step(0);
		const lost = harmed.map((b) => ruins.max[b]! - ruins.health(b).hp);
		expect(lost[0]).toBe(Math.min(RUIN.damage.dumbfire, ruins.max[harmed[0]!]!));
		expect(Math.min(...lost)).toBeLessThan(lost[0]!);
	});

	it('spares the one building it is told to (#927: the roof the beacon stands on)', () => {
		const ruins = new Ruins(layout, TODAY);
		const i = id(biggest);
		const harmed = ruins.hit('dumbfire', onWall(i), 0, 1, 0, 1, i);
		expect(harmed).not.toContain(i);
		expect(harmed.length).toBeGreaterThan(0);
		ruins.step(0);
		expect(ruins.health(i).hp).toBe(ruins.max[i]);
	});

	it('is on by default (#619); ?buildings=off is the kill switch', () => {
		expect(pickRuins('')).toBe(true);
		expect(pickRuins('?buildings=on')).toBe(true);
		expect(pickRuins('?buildings=off')).toBe(false);
		expect(pickRuins('?buildings=0')).toBe(false);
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

	it('burns its fires on the pile at their own height, never in the air beside it (#2387)', () => {
		// The worst cases #2387 found were on seed 4; seed 5 is this file's layout.
		for (const city of [layout, macrossCity(4, { avenue: false, hull: false })])
			city.buildings.forEach((_, i) => {
				const s = rubbleShape(city, i);
				for (const p of s.fires) {
					const up = (p.y - s.ground) / s.height;
					expect(up).toBeGreaterThan(0);
					expect(up).toBeLessThanOrEqual(1);
					// The pile's plan at the fire's height holds it: the heap is there, not air.
					const r = pileRectAt(s, up);
					const at = `fire (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) of building ${i} off its pile`;
					expect(p.x, at).toBeGreaterThanOrEqual(r.x0 - 1e-6);
					expect(p.x, at).toBeLessThanOrEqual(r.x1 + 1e-6);
					expect(p.z, at).toBeGreaterThanOrEqual(r.z0 - 1e-6);
					expect(p.z, at).toBeLessThanOrEqual(r.z1 + 1e-6);
				}
			});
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

describe('a building coming down shudders and sinks (#581)', () => {
	it('starts slow and still, gathers pace, and ends with its top under the ground', () => {
		const tall = heightOf(biggest);
		const at = (t: number) => sinkPose(t, tall, 0.3);
		expect(at(0).drop).toBe(0);
		// Slow at first: a tenth of the way down a third of the way through.
		expect(at(RUIN.sinkS / 3).drop).toBeLessThan(0.12 * tall);
		let last = -1;
		for (let t = 0; t <= RUIN.sinkS; t += 0.05) {
			expect(at(t).drop).toBeGreaterThanOrEqual(last);
			last = at(t).drop;
		}
		expect(at(RUIN.sinkS).drop).toBeGreaterThan(tall);
		expect(at(RUIN.sinkS + 5).drop).toBe(at(RUIN.sinkS).drop);
	});

	it('shudders small and fast, dying away, and two buildings never in step', () => {
		const tall = heightOf(biggest);
		const peak = (from: number, to: number, seed = 0.3) => {
			let most = 0;
			for (let t = from; t < to; t += 0.004) {
				const p = sinkPose(t, tall, seed);
				most = Math.max(most, Math.hypot(p.dx, p.dz));
			}
			return most;
		};
		const first = peak(0, 0.5);
		expect(first).toBeGreaterThan(0.1);
		expect(first).toBeLessThanOrEqual(RUIN.shudder.most * Math.SQRT2);
		expect(peak(RUIN.sinkS - 0.5, RUIN.sinkS)).toBeLessThan(first / 3);
		// Fast: it crosses its rest many times a second.
		let crossings = 0;
		for (let t = 0.004; t < 1; t += 0.004)
			if (Math.sign(sinkPose(t, tall, 0.3).dx) !== Math.sign(sinkPose(t - 0.004, tall, 0.3).dx))
				crossings++;
		expect(crossings).toBeGreaterThan(12);
		expect(sinkPose(0.2, tall, 0.3).dx).not.toBeCloseTo(sinkPose(0.2, tall, 0.7).dx, 3);
		// And still once it has sunk.
		const still = sinkPose(RUIN.sinkS, tall, 0.3);
		expect(Math.abs(still.dx) + Math.abs(still.dz)).toBe(0);
	});

	it('brings its collision down with it, never under the pile, and puts it back', () => {
		const boxes = cityProxies(layout);
		const i = id(biggest);
		const shape = rubbleShape(layout, i);
		const before = JSON.stringify(boxes);
		const was = saveBoxes(layout, boxes, i);
		const parts = biggest.parts;
		const floor = shape.ground + shape.height * RUIN.craftShare;
		const tops = () => was.map((w) => w.box.center.y + w.box.half.y);
		sinkBoxes(layout, boxes, i, shape, 10);
		tops().forEach((top, k) => expect(top).toBeCloseTo(Math.max(floor, parts[k]!.y1 - 10), 6));
		for (const w of was)
			expect(w.box.center.y - w.box.half.y).toBeGreaterThanOrEqual(shape.ground - 1e-6);
		sinkBoxes(layout, boxes, i, shape, Infinity);
		for (const top of tops()) expect(top).toBeCloseTo(floor, 6);
		// All the way down is the pile collapseBoxes leaves.
		const other = cityProxies(layout);
		collapseBoxes(layout, other, i, shape);
		expect(JSON.stringify(other)).toBe(JSON.stringify(boxes));
		restoreBoxes(was);
		expect(JSON.stringify(boxes)).toBe(before);
	});

	it('says which marks are on it: its walls and roof, not the street across from it', () => {
		const i = 4;
		const b = layout.buildings[i]!;
		const f = footprintOf(b);
		const p = b.parts[0]!;
		expect(
			onBuilding(layout, i, { x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2, z: p.z0 - 0.05 })
		).toBe(true);
		expect(
			onBuilding(layout, i, { x: (f.x0 + f.x1) / 2, y: heights[i]!, z: (f.z0 + f.z1) / 2 })
		).toBe(true);
		expect(onBuilding(layout, i, { x: f.x0 - 8, y: 1, z: f.z0 })).toBe(false);
		expect(onBuilding(layout, i, { x: f.x0, y: heights[i]! + 20, z: f.z0 })).toBe(false);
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
