import { describe, expect, it } from 'vitest';
import { boxFaces } from '../collision/cuts';
import { floorBelow } from '../collision/floor';
import { rayBox } from '../collision/proxy';
import { macrossCity } from '../city/levels';
import { groundTop } from '../city/ground';
import { citySim } from '../city/simCity';
import { groundSurface } from '../city/surface';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { pushClear } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunInput } from '../run';
import { checkLand } from './land.checks';
import { DUNES, greenAt, landTop, outwards, RINGS, sandAt, type MoundKind } from './land';
import { EARTH_TOWN, townLayout } from './town';

const SEARCH = '?biome=earth&cityseed=5';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const begin = (): Run => startRun(rules, { from: 'deck', speed: 0, stages: [] });
const going = (sprint: boolean) =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint, gas: sprint }) });
const { layout } = sim;
const land = layout.land!;
const of = (kind: MoundKind) => land.filter((m) => m.kind === kind);

/** Steps the pilot from `from` along +x or wherever `yaw` faces, and hands each step's feet to `each`. */
function walk(from: { x: number; z: number }, yaw: number, ticks: number, input: RunInput) {
	const y = landTop(layout, from.x, from.z);
	let run = placePilot(begin(), rules, { ...from, y }, yaw);
	const path = [run.foot!];
	for (let t = 0; t < ticks; t++) {
		run = stepRun(run, input, rules).run;
		path.push(run.foot!);
	}
	return path;
}

describe('the land round the Earth town (#2891)', () => {
	it.each([1, 5, 42])('leaves less and less to hide behind on the way out (seed %i)', checkLand);

	it('is the same land for a seed, and none of it is in Macross City', () => {
		expect(townLayout(5).land).toEqual(land);
		expect(townLayout(6).land).not.toEqual(land);
		const city = macrossCity(5);
		expect(city.land).toBeUndefined();
		expect(landTop(city, 0, 0)).toBe(0);
	});

	it('goes from green to bare to sand, a little at a time', () => {
		expect([greenAt(0, 0), sandAt(0, 0)]).toEqual([1, 0]);
		const between = (RINGS.green[1] + RINGS.sand[0]) / 2;
		expect([greenAt(0, between), sandAt(0, between)]).toEqual([0, 0]);
		expect([greenAt(0, RINGS.sand[1]), sandAt(0, RINGS.sand[1])]).toEqual([0, 1]);
		// No hard line: a stride never crosses more than a few hundredths of a ring.
		for (let z = 0; z < 600; z++) {
			expect(Math.abs(greenAt(0, z) - greenAt(0, z + 1))).toBeLessThan(0.03);
			expect(Math.abs(sandAt(0, z) - sandAt(0, z + 1))).toBeLessThan(0.03);
		}
	});

	it('is the height it is drawn at, for the feet, a round and what is set down on it', () => {
		const ground = sim.world.boxes.map((b) => b.box);
		for (const m of [...of('dune').slice(0, 12), ...of('heap').slice(0, 12)]) {
			const { x, z } = m.box.center;
			const top = landTop(layout, x, z);
			expect(top).toBeGreaterThan(0.3);
			expect(floorBelow(ground, x, 40, z)).toBeCloseTo(top, 6);
			expect(groundTop(layout, x, z)).toBeCloseTo(top, 6);
			const own = rayBox(m.box, { x, y: 40, z }, { x: 0, y: -1, z: 0 }, 60)!;
			expect(40 - own).toBeLessThanOrEqual(top + 1e-6);
			// Closed: it has faces all round, a flat of them its top.
			expect(boxFaces(m.box).length).toBeGreaterThan(6);
		}
	});

	it('sounds soft in the grass, on unpaved dirt roads and on the sand, hard on paved streets and bare concrete', () => {
		const at = (x: number, z: number) =>
			groundSurface(layout, { x, y: groundTop(layout, x, z), z });
		expect(at(-24, -26)).toBe('grass');
		expect(at(0, 500)).toBe('grass');
		// Paved downtown main street is concrete; unpaved outskirts main & outer cross streets are soft dirt.
		expect(at(-60, 0)).toBe('concrete');
		expect(at(-240, 0)).toBe('grass');
		expect(at(0, 166)).toBe('grass');
		const heap = of('heap')[0]!.box.center;
		expect(at(heap.x, heap.z)).toBe('concrete');
	});
});

describe('on foot on uneven ground (#2891)', () => {
	it.each([false, true])('goes up and over the dunes without a hitch (sprinting: %s)', (sprint) => {
		// Across the open sand, over one dune after another.
		const path = walk({ x: -330, z: -420 }, Math.PI / 2, 900, going(sprint));
		const flat = path.slice(60);
		const speeds = flat.slice(1).map((p, i) => p.position.x - flat[i]!.position.x);
		const usual = speeds.reduce((a, b) => a + b, 0) / speeds.length;
		expect(usual).toBeGreaterThan(0.03);
		for (const [i, p] of flat.entries()) {
			expect(p.grounded, `step ${i}`).toBe(true);
			expect(p.position.y).toBeCloseTo(landTop(layout, p.position.x, p.position.z), 3);
		}
		for (const s of speeds) expect(s).toBeCloseTo(usual, 2);
		expect(Math.max(...flat.map((p) => p.position.y))).toBeGreaterThan(0.4);
	});

	it('climbs a heap of rubble and comes down off the far side', () => {
		// One with room to walk at it: no lump of wall in the way of the line.
		const climbed = of('heap').filter((m) => {
			const { x, z } = m.box.center;
			const path = walk({ x: x - 14, z }, Math.PI / 2, 420, going(false));
			const top = Math.max(...path.map((p) => p.position.y));
			const end = path.at(-1)!.position;
			return top > 0.8 && end.x > x + 6;
		});
		expect(climbed.length).toBeGreaterThan(of('heap').length / 4);
	});

	it('is never thrown aside by a heap it jumps at (review of #3067)', () => {
		let worst = 0;
		// The reviewer's own: a sprint at the heap by (248, 90) with one jump; then others, from two sides.
		const heaps = of('heap').filter((_, i) => i % 3 === 0);
		const near = of('heap').reduce((a, b) => {
			const far = (m: typeof a) => Math.hypot(m.box.center.x - 247.9, m.box.center.z - 89.7);
			return far(b) < far(a) ? b : a;
		});
		for (const m of [near, ...heaps])
			for (const yaw of m === near
				? [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4)
				: [0.8, 3.9])
				for (const out of m === near ? [3, 4, 5, 6, 7] : [4.5, 6]) {
					const { x, z } = m.box.center;
					const [ux, uz] = [Math.sin(yaw), Math.cos(yaw)];
					const from = { x: x - ux * 14, z: z - uz * 14 };
					const y = landTop(layout, from.x, from.z);
					let run = placePilot(begin(), rules, { ...from, y }, yaw);
					let pressed = false;
					for (let t = 0; t < 170; t++) {
						const was = run.foot!.position;
						const jump: boolean = !pressed && Math.hypot(was.x - x, was.z - z) < out;
						pressed ||= jump;
						run = stepRun(
							run,
							hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, jump }) }),
							rules
						).run;
						const now = run.foot!.position;
						worst = Math.max(worst, Math.hypot(now.x - was.x, now.z - was.z));
					}
				}
		// A sprint's step and a push out of what it met: never metres.
		expect(worst).toBeLessThan(0.6);
	});

	it('is stopped by a lump of wall taller than a step', () => {
		const { box } = of('chunk').reduce((a, b) => (a.box.half.y > b.box.half.y ? a : b));
		const boxes = [box];
		const p = { x: box.center.x, z: box.center.z };
		pushClear(boxes, p, 0.45, 1.8, 0.3);
		expect(Math.hypot(p.x - box.center.x, p.z - box.center.z)).toBeGreaterThan(0.3);
	});
});

describe('a car on the sand (#2891)', () => {
	it('is stopped at a heap of rubble, not thrown across it (review of #3067)', () => {
		const { cars, code: drive, tuning } = rules.drive!;
		const seat = drive.boardCar({ car: cars[0]!, runs: true }, undefined, tuning);
		let worst = 0;
		for (const m of of('heap').filter((_, i) => i % 4 === 0)) {
			const { x, z } = m.box.center;
			const at = { x: x - 25, y: 0, z };
			let run: Run = {
				...placePilot(begin(), rules, at, 0),
				drive: { ...seat, ...at, heading: Math.PI / 2 }
			};
			for (let t = 0; t < 200; t++) {
				const was = run.drive!;
				run = stepRun(run, going(true), rules).run;
				if (!run.drive) break;
				worst = Math.max(worst, Math.hypot(run.drive.x - was.x, run.drive.z - was.z));
			}
		}
		expect(worst).toBeLessThan(1.2);
	});

	it('drives up and over the dunes, meeting nothing', () => {
		const { cars, code: drive, tuning } = rules.drive!;
		const seat = drive.boardCar({ car: cars[0]!, runs: true }, undefined, tuning);
		const start = { x: -330, z: -420 };
		let run: Run = {
			...placePilot(begin(), rules, { ...start, y: landTop(layout, start.x, start.z) }, 0),
			drive: { ...seat, ...start, y: landTop(layout, start.x, start.z), heading: Math.PI / 2 }
		};
		let high = 0;
		for (let t = 0; t < 420; t++) {
			const step = stepRun(run, going(true), rules);
			expect(step.drive?.step?.struck ?? []).toEqual([]);
			run = step.run;
			high = Math.max(high, run.drive!.y);
		}
		expect(run.drive!.x).toBeGreaterThan(start.x + 60);
		expect(high).toBeGreaterThan(0.4);
		expect(high).toBeLessThan(DUNES.tall[1] + 0.6);
	});
});

it('keeps every pose and the way in clear of the land (#2891)', () => {
	for (const m of land.filter((l) => l.kind !== 'dune')) {
		const { x, z } = m.box.center;
		expect(Math.abs(z), 'off the line of the main street').toBeGreaterThan(8);
		expect(outwards(x, z)).toBeLessThan(RINGS.sand[1]);
	}
	const { ground } = EARTH_TOWN;
	for (const m of of('dune')) {
		const { x, z } = m.box.center;
		expect(x > ground.x0 && x < ground.x1 && z > ground.z0 && z < ground.z1).toBe(true);
	}
});
