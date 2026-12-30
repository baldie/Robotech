import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { surfaceAt } from '../../core/city/surface';
import { wallTopAt } from '../../core/city/stairFrame';
import type { Part } from '../../core/city/layout';
import { garageBoxes } from '../../core/earth/garage';
import { cityProxies } from '../../core/city/biome';
import { macrossCity } from '../../core/city/levels';
import { homesOf } from '../../core/earth/homes.checks';
import { kindOf } from '../../core/earth/homePlans';
import { at, dataOf, townOf } from '../../core/earth/scout.checks';
import { markSolids, onSwingDoor, swingDoorsIn } from '../../core/earth/shotMarks';
import type { Hole } from '../../core/gun/holes';
import { buildCityRules } from '../../core/net/cityRules';
import { startRun } from '../../core/net/start';
import type { BlasterShot } from '../../core/onfoot/blaster';
import { placePilot } from '../../core/onfoot/placePilot';
import { code, hands } from '../../core/players/hands.checks';
import { stepRun, type RunStep } from '../../core/run';
import type { CityBiome } from './biome';
import type { HoleKit } from './holeKit';
import { wireCityMarks } from './marks.wire';

// Bullet holes on Earth (#4099): fired through `stepRun` in the town, laid by the page's own wiring.
const { sim } = townOf(5);
const { layout } = sim;
const doors = swingDoorsIn(layout);
const rules = buildCityRules(dataOf(5), code, { sim });
const start = startRun(rules, { from: 'deck', speed: 0, stages: [] });
const SHOOT = hands({ shoot: () => true });
const AROUND = [0, 0.5, 1.1, 1.57, 2.2, 3.14, 3.9, 4.71, 5.4];

let scene: Scene;
let marks: ReturnType<typeof wireCityMarks>;
let kit: HoleKit;
beforeAll(async () => {
	scene = new Scene(new NullEngine());
	const city = { layout } as CityBiome;
	marks = wireCityMarks({
		scene,
		search: '?scorch=off&hopcracks=off',
		city: () => city,
		run: () => start,
		rules: () => rules,
		inSpace: () => false,
		jets: () => {},
		ruins: () => null,
		muzzle: () => null
	});
	await marks.ask(city);
	marks.holesFrame(true, 16);
	kit = (globalThis as { __robotechHoles?: HoleKit }).__robotechHoles!;
});
afterAll(() => scene.dispose());
beforeEach(() => marks.reset());

/** The marks `step` lays. */
function laid(step: RunStep): Hole[] {
	const before = kit.pool.laid;
	marks.holeShots(step, step.gun?.shots ?? []);
	const n = kit.pool.laid - before;
	return n ? kit.pool.marks.slice(-n) : [];
}

/** One press of the hand blaster from `from`, looking along `yaw` and `pitch`. */
function press(from: { x: number; z: number }, yaw: number, pitch: number): RunStep {
	const placed = placePilot(start, rules, at(from.x, from.z), yaw);
	return stepRun({ ...placed, foot: { ...placed.foot!, pitch }, scouts: [] }, SHOOT, rules);
}

/** A step whose `gun` landed a round on the world at `to`. */
const told = (gun: 'blaster' | 'armour', from: BlasterShot['from'], to: BlasterShot['to']) =>
	({
		run: start,
		[gun]: { shot: { from, to, travelMs: 40, lands: 'world' } satisfies BlasterShot }
	}) as unknown as RunStep;

/** Whether a round at `p` is on the outside of `parts`: not gone in by a doorway to a wall within. */
const onOutside = (parts: readonly Part[], p: BlasterShot['to']) =>
	!!surfaceAt(parts, p, 0.02) &&
	!parts.some((q) => {
		const under = Math.min(p.y - q.y0, wallTopAt(q, p.x, p.z) - p.y);
		return Math.min(under, p.x - q.x0, q.x1 - p.x, p.z - q.z0, q.z1 - p.z) > 0.03;
	});

describe("the rider's shots on Earth's walls (#4099)", () => {
	it('leave a mark where they land, on every building and from all round it', () => {
		const bare: string[] = [];
		const missed: string[] = [];
		layout.buildings.forEach((b, i) => {
			const { x0, x1, z0, z1 } = b.lot;
			const sides = new Set<number>();
			for (const yaw of AROUND)
				for (const off of [-2.5, 0.3, 3]) {
					const back = Math.max(x1 - x0, z1 - z0) / 2 + 6;
					const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
					const from = {
						x: (x0 + x1) / 2 - s * back + c * off,
						z: (z0 + z1) / 2 - c * back - s * off
					};
					marks.reset();
					const step = press(from, yaw, 0.12);
					const shot = step.blaster?.shot;
					if (shot?.lands !== 'world' || shot.pane || !onOutside(b.parts, shot.to)) continue;
					const [mark] = laid(step);
					if (!mark) {
						if (!onSwingDoor(doors, shot.to)) missed.push(`${i} at ${Object.values(shot.to)}`);
						continue;
					}
					const d = [mark.x - shot.to.x, mark.y - shot.to.y, mark.z - shot.to.z];
					// Where it landed, flat on that face, and facing whoever fired.
					expect(Math.hypot(...d), `building ${i}`).toBeLessThan(0.5);
					expect(Math.abs(d[0]! * mark.nx + d[1]! * mark.ny + d[2]! * mark.nz)).toBeLessThan(0.07);
					const { from: f, to } = shot;
					expect(
						(f.x - to.x) * mark.nx + (f.y - to.y) * mark.ny + (f.z - to.z) * mark.nz
					).toBeGreaterThan(0);
					sides.add(yaw);
				}
			if (sides.size < 3) bare.push(`${i} ${b.prefab?.id ?? 'house'}: ${sides.size}`);
		});
		expect(bare).toEqual([]);
		expect(missed).toEqual([]);
	});

	/** The long wall of a ruined warehouse, square on: a round from 8 m off it. */
	const wall = layout.buildings.find((b) => b.prefab?.id === 'ruin-warehouse')!.parts[0]!;

	it("are the hand blaster's, the saddle gun's and the armour's alike, each its own mark", () => {
		const to = at((wall.x0 + wall.x1) / 2, wall.z0, (wall.y0 + wall.y1) / 2);
		const from = { ...to, z: to.z - 8 };
		for (const gun of ['blaster', 'armour'] as const)
			for (let shot = 1; shot <= 6; shot++) {
				expect(laid(told(gun, from, to))).toHaveLength(1);
				expect(kit.pool.marks.length).toBe(gun === 'blaster' ? shot : 6 + shot);
			}
		const spots = new Set(kit.pool.marks.map((m) => `${m.x},${m.y}`));
		expect(spots.size).toBe(12);
	});

	it('leave none on a swing door, whose leaf moves from under it, but do beside it', () => {
		expect(doors.length).toBeGreaterThan(0);
		for (const { door: d } of doors) {
			const shoot = (along: number) => {
				const spot = (k: 0 | 1) => d.a[k] + (d.b[k] - d.a[k]) * along;
				const to = at(spot(0), spot(1), d.y0 + 1);
				return laid(told('blaster', at(to.x + d.out[0] * 5, to.z + d.out[1] * 5, to.y), to));
			};
			expect(shoot(0.3)).toEqual([]);
		}
	});

	it('go with a garage door as it rolls up, and it takes no more till the next run', () => {
		const g = layout.garages![0]!;
		const { door } = garageBoxes(g);
		const wide = door.half.x > door.half.z;
		const front = wide ? Math.cos(g.yaw) : Math.sin(g.yaw);
		const to = { ...door.center };
		to[wide ? 'z' : 'x'] += Math.sign(front) * Math.min(door.half.x, door.half.z);
		const from = { ...to };
		from[wide ? 'z' : 'x'] += Math.sign(front) * 6;
		const live = () => kit.pool.marks.filter((m) => m.born > -Infinity).length;
		expect(laid(told('armour', from, to))).toHaveLength(1);
		expect(live()).toBe(1);
		const opens = { run: start, garageDoors: [{ garage: 0, at: to }] } as unknown as RunStep;
		marks.holeShots(opens, []);
		expect(live()).toBe(0);
		expect(laid(told('armour', from, to))).toEqual([]);
		marks.reset();
		expect(laid(told('armour', from, to))).toHaveLength(1);
	});

	it('leave none between the balusters of a porch rail', () => {
		const rails = homesOf(layout.buildings).flatMap(({ b, id }) => {
			const town = { ...layout, buildings: [b], land: [] };
			const gone = cityProxies(town, [], { cars: false }).length - markSolids(town).length;
			return Array<string>(gone).fill(kindOf(id));
		});
		// Two on each bungalow, and three on each farmhouse and mobile home.
		const count = (kind: string) => rails.filter((k) => k === kind).length;
		const homes = (kind: string) =>
			homesOf(layout.buildings).filter((h) => kindOf(h.id) === kind).length;
		expect(count('bungalow')).toBe(2 * homes('bungalow'));
		expect(count('farmhouse')).toBe(3 * homes('farmhouse'));
		expect(count('mobile')).toBe(3 * homes('mobile'));
		expect(rails).toHaveLength(count('bungalow') + count('farmhouse') + count('mobile'));
	});

	it("leave Macross City's surfaces as they were", () => {
		const city = macrossCity(5);
		expect(markSolids(city).map((s) => s.box)).toEqual(cityProxies(city, [], { cars: false }));
		expect(swingDoorsIn(city)).toEqual([]);
	});
});
