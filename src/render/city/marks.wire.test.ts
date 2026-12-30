import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { surfaceAt } from '../../core/city/surface';
import { at, dataOf, townOf } from '../../core/earth/scout.checks';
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

describe("the rider's shots on Earth's walls (#4099)", () => {
	it('leave a mark where they land, on every building and from all round it', () => {
		const bare: string[] = [];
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
					if (shot?.lands !== 'world' || shot.pane || !surfaceAt(b.parts, shot.to, 0.02)) continue;
					const [mark] = laid(step);
					if (!mark) continue;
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
			if (sides.size < 4) bare.push(`${i} ${b.prefab?.id ?? 'house'}: ${sides.size}`);
		});
		expect(bare).toEqual([]);
	});
});
