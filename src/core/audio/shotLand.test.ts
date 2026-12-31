// Where the rider's shots land on Earth (#3451), fired through `stepRun` in the town.
import { describe, expect, it } from 'vitest';
import { breakKindOf, TRUNK } from '../city/breakables';
import { itemSize } from '../city/kits';
import { buildingParts, surfaceAt } from '../city/surface';
import { homesOf } from '../earth/homes.checks';
import { at, dataOf, townOf } from '../earth/scout.checks';
import { homeWindows } from '../earth/homeInterior';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import type { BlasterShot } from '../onfoot/blaster';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunStep } from '../run';
import { CITY_CLASS, CITY_IDLE, CITY_LIMITS, CITY_USES, stepCity } from './city';
import { shotLandings } from './shotLand';

const { sim } = townOf(5);
const { layout, dressing } = sim;
const rules = buildCityRules(dataOf(5), code, { sim });
const start = startRun(rules, { from: 'deck', speed: 0, stages: [] });
const SHOOT = hands({ shoot: () => true });
const landings = (step: RunStep) => shotLandings(step, layout, dressing, rules);

/** One press from `from`, looking along `yaw` and `pitch`: the step that fired. */
function press(from: { x: number; z: number }, yaw: number, pitch = 0): RunStep {
	const placed = placePilot(start, rules, at(from.x, from.z), yaw);
	const run: Run = { ...placed, foot: { ...placed.foot!, pitch }, scouts: [] };
	const step = stepRun(run, SHOOT, rules);
	expect(step.blaster?.shot).toBeDefined();
	return step;
}

/** A step whose `gun` shot met the world at `to`. */
function told(gun: 'blaster' | 'armour', to: BlasterShot['to'], more: Partial<BlasterShot> = {}) {
	const shot: BlasterShot = { from: at(0, 0), to, travelMs: 40, lands: 'world', ...more };
	return { run: start, [gun]: { shot } } as unknown as RunStep;
}

describe('a shot landing on Earth (#3451)', () => {
	it('splinters a wooden home shot at from across the street, when the bolt gets there', () => {
		let walls = 0;
		for (const { building, b, id } of homesOf(layout.buildings)) {
			const w = homeWindows(b, id).find((p) => p.y0 < 3);
			if (!w) continue;
			const mid = { x: (w.a[0] + w.b[0]) / 2, z: (w.a[1] + w.b[1]) / 2 };
			const from = { x: mid.x + w.out[0] * 15, z: mid.z + w.out[1] * 15 };
			// Over the window, at the wall or the roof's edge.
			const step = press(from, Math.atan2(-w.out[0], -w.out[1]), 0.12);
			const shot = step.blaster!.shot!;
			const on = surfaceAt(
				buildingParts({ ...layout, buildings: [layout.buildings[building]!] }),
				shot.to,
				0.05
			);
			if (shot.lands !== 'world' || shot.pane || !on) continue;
			walls++;
			expect(landings(step)).toEqual([{ event: 'timber', at: shot.to, delayMs: shot.travelMs }]);
			expect(shot.travelMs).toBeGreaterThan(0);
		}
		expect(walls).toBeGreaterThan(5);
	});

	it("is heard on the ground at the pilot's feet", () => {
		const heard = [-60, -20, 20, 60].flatMap((x) => {
			const step = press({ x, z: 0 }, Math.PI / 2, -0.6);
			expect(step.blaster!.shot!.lands).toBe('world');
			return landings(step).map((l) => l.event);
		});
		expect(heard).toHaveLength(4);
		for (const event of heard) expect(['ground', 'grass']).toContain(event);
	});

	it('cracks on a tree, from any side', () => {
		const trees = dressing.filter((p) => breakKindOf(p.item) === 'tree' && !p.left && p.y < 0.5);
		expect(trees.length).toBeGreaterThan(5);
		let struck = 0;
		for (const [i, p] of trees.slice(0, 40).entries()) {
			const yaw = i * 0.7;
			const step = press({ x: p.x - Math.sin(yaw) * 4, z: p.z - Math.cos(yaw) * 4 }, yaw);
			const { to, lands } = step.blaster!.shot!;
			const off = Math.max(Math.abs(to.x - p.x), Math.abs(to.z - p.z));
			if (lands !== 'world' || off > TRUNK * p.scale + 0.01) continue;
			struck++;
			expect(landings(step).map((l) => l.event)).toEqual(['treeHit']);
		}
		expect(struck).toBeGreaterThan(5);
	});

	it("is the saddle gun's and the armour's too", () => {
		for (const gun of ['blaster', 'armour'] as const)
			expect(landings(told(gun, at(20, 0)))).toEqual([
				{ event: 'ground', at: at(20, 0), delayMs: 40 }
			]);
	});

	it('leaves what sounds for itself to it: glass, a car, what the shot breaks', () => {
		expect(landings(told('blaster', at(20, 0), { pane: '1:2' }))).toEqual([]);
		const on = (kind: 'car' | 'heap') => {
			const p = dressing.find((d) => breakKindOf(d.item) === kind && !d.barricade && d.y < 0.5)!;
			return {
				id: dressing.indexOf(p),
				to: at(p.x, p.z, p.y + (itemSize(p.item)[1] * p.scale) / 2)
			};
		};
		expect(landings(told('armour', on('car').to))).toEqual([]);
		const moved = start.cars![0]!;
		expect(landings(told('blaster', at(moved.x, moved.z, moved.y + 0.6)))).toEqual([]);
		// A crate splinters where it is hit, the shot that breaks it too (#4291); the ground where one stood is ground.
		const { id, to } = on('heap');
		const street = start.street!;
		const withBreaks = (more: object): RunStep => {
			const step = told('blaster', to);
			return {
				...step,
				run: { ...start, street: { ...street, breaks: { ...street.breaks, ...more } } }
			};
		};
		const events = (more: object) => landings(withBreaks(more)).map((l) => l.event);
		expect(events({})).toEqual(['timber']);
		expect(events({ due: [id], gone: { [id]: 'heap' } })).toEqual(['timber']);
		expect(events({ gone: { [id]: 'heap' } })).toHaveLength(1);
		expect(events({ gone: { [id]: 'heap' } })).not.toEqual(['timber']);
	});

	it('is nothing for a shot at an Invid or into the sky, nor with no shot', () => {
		expect(landings(told('blaster', at(20, 0), { lands: 'target' }))).toEqual([]);
		expect(landings(told('armour', at(20, 0), { lands: 'none' }))).toEqual([]);
		expect(landings({ run: start } as unknown as RunStep)).toEqual([]);
	});

	it("keeps the armour's ten a second to a few at once, and no splinter twice running", () => {
		for (const event of ['timber', 'wall', 'ground', 'treeHit'] as const) {
			let state = CITY_IDLE;
			const clips: string[] = [];
			for (let ms = 0; ms < 3000; ms += 100) {
				const next = stepCity(state, ms, [{ event, distance: 15 }], () => 0.4);
				state = next.state;
				clips.push(...next.plays.map((p) => p.clip));
			}
			expect(clips.length).toBeLessThanOrEqual(16);
			expect(CITY_LIMITS[CITY_CLASS[event]].voices.desktop).toBeLessThanOrEqual(3);
			if (CITY_USES[event].clips.length > 1)
				clips.forEach((c, i) => expect(c).not.toBe(clips[i + 1]));
		}
	});
});
