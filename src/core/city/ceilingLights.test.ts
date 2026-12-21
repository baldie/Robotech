import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { interiorFor, type Interior } from './interior';
import { RUIN, Ruins } from './ruin';
import {
	CeilingLights,
	LIGHTS_OUT,
	outShare,
	pickLightsOut,
	type LightState
} from './ceilingLights';

const layout = macrossCity(5);
// A building with plenty of panels, a few floors of them.
const id = layout.buildings.findIndex((_, i) => {
	if (i > 80) return false;
	const inside = interiorFor(layout, i);
	return inside.floors.length >= 3 && inside.floors.reduce((n, f) => n + f.lights.length, 0) >= 60;
});
const inside = interiorFor(layout, id);
const total = inside.floors.reduce((n, f) => n + f.lights.length, 0);
const part = layout.buildings[id]!.parts[0]!;
/** A hit on its first part's x0 face, low down. */
const wall = { x: part.x0, y: part.y0 + 4, z: (part.z0 + part.z1) / 2 };

function states(lights: CeilingLights, b = id, ins: Interior = inside): LightState[] {
	const out: LightState[] = [];
	ins.floors.forEach((f, k) => f.lights.forEach((_, j) => out.push(lights.state(b, k, j))));
	return out;
}
const count = (s: LightState[], which: LightState) => s.filter((x) => x === which).length;

/** Harms the building to `share` of its toughness gone, every hit at `at`. */
function harm(ruins: Ruins, share: number, at = wall, now = { t: 0 }) {
	const goal = ruins.max[id]! * (1 - share);
	for (let n = 0; n < 5000 && ruins.health(id).hp > goal + 0.5; n++) {
		ruins.hit('round', at, now.t);
		ruins.step(now.t);
		now.t += 0.05;
	}
}

describe('outShare (#626)', () => {
	it('is none whole, half just short of wounded, all once wounded', () => {
		expect(outShare({ hp: 100, max: 100, stage: 'standing' })).toBe(0);
		const short = 100 * RUIN.wounded + 0.01;
		expect(outShare({ hp: short, max: 100, stage: 'standing' })).toBeCloseTo(
			LIGHTS_OUT.atWounded,
			3
		);
		expect(outShare({ hp: 30, max: 100, stage: 'wounded' })).toBe(1);
		expect(outShare({ hp: 0, max: 100, stage: 'rumbling' })).toBe(1);
	});
});

describe('Ruins.hits (#626)', () => {
	it('keeps where hits landed, and a new run forgets them', () => {
		const ruins = new Ruins(layout);
		ruins.hit('missile', wall, 0, 1, 0.5);
		ruins.step(0);
		expect(ruins.hits(id)).toEqual([]);
		ruins.step(0.6);
		expect(ruins.hits(id)).toEqual([wall]);
		const run = ruins.run;
		ruins.reset();
		expect(ruins.hits(id)).toEqual([]);
		expect(ruins.run).toBe(run + 1);
	});
});

describe('CeilingLights (#626)', () => {
	it('picks a building with lights to test on', () => {
		expect(id).toBeGreaterThanOrEqual(0);
		expect(total).toBeGreaterThanOrEqual(60);
	});

	it('leaves a whole building lit, none flickering', () => {
		const ruins = new Ruins(layout);
		const lights = new CeilingLights(layout.seed, ruins);
		lights.update(id, inside);
		expect(count(states(lights), 'on')).toBe(total);
	});

	it('puts out lights in step with the harm, nearest the hit first, a few flickering', () => {
		const ruins = new Ruins(layout);
		const lights = new CeilingLights(layout.seed, ruins);
		harm(ruins, 0.3);
		lights.update(id, inside);
		const s = states(lights);
		const want = Math.round(total * outShare(ruins.health(id)));
		expect(count(s, 'out')).toBe(want);
		expect(want).toBeGreaterThan(total * 0.15);
		expect(count(s, 'flicker')).toBeGreaterThan(0);
		// Out ones lie nearer the hit than lit ones, on average.
		const dist: Record<string, number[]> = { out: [], on: [] };
		let i = 0;
		inside.floors.forEach((f) =>
			f.lights.forEach((r) => {
				const st = s[i++]!;
				const d = Math.hypot(
					(r.x0 + r.x1) / 2 - wall.x,
					f.ceiling - wall.y,
					(r.z0 + r.z1) / 2 - wall.z
				);
				(st === 'out' ? dist.out! : dist.on!).push(d);
			})
		);
		const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
		expect(mean(dist.out!)).toBeLessThan(mean(dist.on!) - 5);
	});

	it('never brings a light back on as the harm grows, wherever the next hits land', () => {
		const ruins = new Ruins(layout);
		const lights = new CeilingLights(layout.seed, ruins);
		const now = { t: 0 };
		harm(ruins, 0.2, wall, now);
		const v0 = lights.update(id, inside);
		const before = states(lights);
		const far = { x: part.x1, y: part.y1 - 2, z: part.z1 - 1 };
		harm(ruins, 0.4, far, now);
		expect(lights.update(id, inside)).not.toBe(v0);
		const after = states(lights);
		before.forEach((st, i) => {
			if (st === 'out') expect(after[i]).toBe('out');
		});
		expect(count(after, 'out')).toBeGreaterThan(count(before, 'out'));
	});

	it('is the same for the same city and harm, walking out and back in', () => {
		const run = () => {
			const ruins = new Ruins(layout);
			const lights = new CeilingLights(layout.seed, ruins);
			harm(ruins, 0.25);
			lights.update(id, inside);
			return { lights, s: states(lights), ruins };
		};
		const a = run();
		expect(run().s).toEqual(a.s);
		// Updating again, unharmed since, changes nothing.
		const v = a.lights.update(id, inside);
		expect(a.lights.update(id, inside)).toBe(v);
		expect(states(a.lights)).toEqual(a.s);
		// Another city seed spreads them otherwise.
		const other = new CeilingLights(layout.seed + 1, a.ruins);
		other.update(id, inside);
		expect(states(other)).not.toEqual(a.s);
	});

	it('puts every light out once the building is wounded, and a new run lights them again', () => {
		const ruins = new Ruins(layout);
		const lights = new CeilingLights(layout.seed, ruins);
		// Wounded at the last leg since #1632.
		harm(ruins, 1 - ruins.woundedShare + 0.02);
		expect(ruins.health(id).stage).toBe('wounded');
		lights.update(id, inside);
		expect(count(states(lights), 'out')).toBe(total);
		ruins.reset();
		lights.update(id, inside);
		expect(count(states(lights), 'on')).toBe(total);
	});

	it('?lightsout=off is the kill switch', () => {
		expect(pickLightsOut('')).toBe(true);
		expect(pickLightsOut('?lightsout=off')).toBe(false);
		expect(pickLightsOut('?lightsout=0')).toBe(false);
	});
});

describe('CeilingLights.takeDarkened (#2175)', () => {
	it('reports nothing on a first look at a building already hurt', () => {
		const ruins = new Ruins(layout);
		harm(ruins, 0.5 * (1 - RUIN.wounded));
		const lights = new CeilingLights(layout.seed, ruins);
		lights.update(id, inside);
		expect(count(states(lights), 'out')).toBeGreaterThan(0);
		expect(lights.takeDarkened()).toEqual([]);
	});

	it('reports a few panels going dark while drawn, once each, under their ceilings', () => {
		const ruins = new Ruins(layout);
		const lights = new CeilingLights(layout.seed, ruins);
		lights.update(id, inside);
		harm(ruins, 0.5 * (1 - RUIN.wounded));
		lights.update(id, inside);
		const dark = lights.takeDarkened();
		expect(dark.length).toBeGreaterThan(0);
		expect(dark.length).toBeLessThanOrEqual(LIGHTS_OUT.darkenedPerChange);
		for (const d of dark) {
			expect(d.id).toBe(id);
			expect(Number.isFinite(d.at.x + d.at.y + d.at.z)).toBe(true);
		}
		expect(lights.takeDarkened()).toEqual([]);
	});
});
