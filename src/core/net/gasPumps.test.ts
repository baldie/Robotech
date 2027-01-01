// The gas stations' pumps in a run (#4019): shot as the game shoots them, through `stepRun`.
import { describe, expect, it } from 'vitest';
import { groundTop } from '../city/ground';
import { GAS_PUMPS, pumpId, type GasStation } from '../earth/gasPumps';
import { SCRAP_CODE } from '../earth/scrapStep';
import { scoutAt, scoutUp } from '../earth/scout';
import { soldierAt } from '../earth/soldier';
import { dataOf, townOf } from '../earth/scout.checks';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { placePilot } from '../onfoot/placePilot';
import { stepEvents } from '../players/events';
import { code, hands } from '../players/hands.checks';
import { createWorld, SOLO } from '../players/world';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { buildCityRules } from './cityRules';
import { jsonUnsafe, throughJson } from './json.checks';
import { createLocalServer } from './server';
import { startRun } from './start';
import { createLoopback, createNetClient } from './transport';
import { viewOf } from './view';

const ON = '&gaspumps=on';
const rulesOf = (more = ON, seed = 5): RunRules =>
	buildCityRules(dataOf(seed, more), code, { sim: townOf(seed, more).sim });
const rules = rulesOf();
const sim = townOf(5, ON).sim;

/** The first station; the test fails here with none. */
function station(r = rules): GasStation {
	expect(r.pumps?.at.length ?? 0, 'the town has gas stations that blow').toBeGreaterThan(0);
	return r.pumps!.at[0]!;
}
const begin = (r = rules): Run => ({
	...startRun(r, { from: 'deck', speed: 0, stages: [] }),
	scouts: []
});
const middle = ({ pumps: [a, b] }: GasStation) => ({
	x: (a!.prop.x + b!.prop.x) / 2,
	z: (a!.prop.z + b!.prop.z) / 2
});
/** `far` m off the first pump, on the side away from the second: outside, with a clear line to it. */
function off(s: GasStation, far: number): Vec3 {
	const [a, b] = s.pumps;
	const d = Math.hypot(a!.prop.x - b!.prop.x, a!.prop.z - b!.prop.z);
	const x = a!.prop.x + ((a!.prop.x - b!.prop.x) / d) * far;
	const z = a!.prop.z + ((a!.prop.z - b!.prop.z) / d) * far;
	return { x, y: groundTop(sim.layout, x, z), z };
}
const facing = (from: Vec3, to: { x: number; z: number }) =>
	Math.atan2(to.x - from.x, to.z - from.z);
/** The pilot `far` m from the first pump, facing it, or with the `sight` on it: that is over their shoulder, so a little off the way they face. */
const before = (far: number, run = begin(), sight = 0): Run => {
	const s = station();
	const at = off(s, far);
	return placePilot(run, rules, at, facing(at, s.pumps[0]!.prop) - sight);
};
const STILL = hands();
const SHOOT = hands({ shoot: () => true });
function play(run: Run, ms: number, input: RunInput = STILL, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms / STEP_MS; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const blew = (steps: readonly RunStep[]) =>
	steps.flatMap((s, k) => (s.pumps?.blew ?? []).map((id) => ({ id, ms: k * STEP_MS })));
const falls = (steps: readonly RunStep[]) =>
	steps.flatMap((s) => (s.ruins?.events ?? []).filter((e) => e.kind === 'fall'));
/** `run` with the first pump about to go. */
const lit = (run: Run): Run => ({
	...run,
	pumps: { [pumpId(0, 0)]: { hits: GAS_PUMPS.hits, goesAt: run.clock } }
});
const FAR: Vec3 = { x: -420, y: 0, z: -300 };

describe('the gas pumps in a run (#4019)', () => {
	it('blow at every station of the bigger town with the switch, and at none without it', () => {
		for (const seed of [1, 5, 9, 42]) {
			const [on, today] = [rulesOf(ON, seed), rulesOf('', seed)];
			expect(
				on.pumps?.at.map((s) => s.pumps.length),
				`seed ${seed}`
			).toEqual([2, 2]);
			expect(today.pumps ?? null).toBeNull();
		}
	});

	it('take a few of the pilot’s rounds, then one goes, then the other, then the station', () => {
		const s = station();
		const steps = play(before(12, begin(), 0.045), 12_000, SHOOT);
		const shots = steps.filter((q) => q.blaster?.shot);
		const [first, second, ...more] = blew(steps);
		expect([first?.id, second?.id]).toEqual([pumpId(0, 0), pumpId(0, 1)]);
		expect(more).toEqual([]);
		const fired = steps.slice(0, first!.ms / STEP_MS).filter((q) => q.blaster?.shot);
		expect(fired).toHaveLength(GAS_PUMPS.hits);
		expect(shots.length).toBeGreaterThanOrEqual(fired.length);
		expect(second!.ms - first!.ms).toBeCloseTo(GAS_PUMPS.followMs, -2);
		expect(falls(steps)).toEqual([{ kind: 'fall', building: s.building }]);
		// Each is a mine's blast, for all that hears, sees and feels one.
		expect(steps.flatMap((q) => q.mines?.blew ?? [])).toHaveLength(2);
		expect(steps.at(-1)!.run.death.mia).toBeFalsy();
	});

	it('kill the Scouts under the roof, and hurt what is bigger', () => {
		const s = station();
		const { world } = rules.scouts!;
		const mid = middle(s);
		const spots = [
			mid,
			...s.pumps.map(({ prop: p }) => ({ x: (p.x + mid.x) / 2, z: (p.z + mid.z) / 2 }))
		];
		const scouts = spots.map((p, k) => scoutAt(world, p, 0, k + 1));
		const run = lit({ ...before(40), scouts });
		const steps = play(run, 1500);
		expect(blew(steps)).toHaveLength(2);
		expect(steps.at(-1)!.run.scouts!.filter(scoutUp)).toEqual([]);
		const big = soldierAt(world, mid, 0, 9);
		const hurt = play(lit({ ...before(40), scouts: [big] }), 100).at(-1)!.run.scouts![0]!;
		expect(hurt.health.left).toBeLessThan(big.health.left);
	});

	it('bring the roof down on an Invid that walked in after them', () => {
		const s = station();
		const run = { ...placePilot(begin(), rules, FAR, 0) };
		const building = s.building;
		let now = play(lit(run), 1500).at(-1)!.run;
		expect(now.ruins?.buildings.hurt[building]?.rumbleAt).toBeDefined();
		// It stands there, too late to know: the roof has just begun to come down.
		const soldier = soldierAt(rules.scouts!.world, middle(s), 0, 9);
		for (let t = 0; t < 600 && now.ruins!.buildings.hurt[building]!.fallAt === undefined; t++)
			now = stepRun({ ...now, scouts: [soldier] }, STILL, rules).run;
		expect(now.scouts!.filter(scoutUp)).toEqual([]);
	});

	it('kill a pilot beside one, and not one well back', () => {
		const dies = (far: number) => !!play(lit(before(far)), 200).at(-1)!.run.death.mia;
		expect([dies(3), dies(14)]).toEqual([true, false]);
	});

	it('go for a blast of the pilot’s beside one, and never for the Invid’s', () => {
		const s = station();
		const beside = off(s, 2);
		const run = placePilot(begin(), rules, FAR, 0);
		const mined: Run = {
			...run,
			mines: { held: false, set: [{ id: 0, at: beside, yaw: 0, setAt: 0, goesAt: 0 }], next: 1 }
		};
		expect(blew(play(mined, 1500))).toHaveLength(2);
		const step = (told: Partial<RunStep>) =>
			rules.pumps!.code.pumpsStruck({ run, contact: null, hit: null, ...told }, rules).run.pumps;
		const car = { id: 1, at: beside };
		expect(step({ carBlasts: [car] })).toBeDefined();
		expect(step({ carBlasts: [{ ...car, who: 'scout' }] })).toBeUndefined();
		expect(step({ street: { blasts: [car] } })).toBeDefined();
		expect(step({ street: { blasts: [{ ...car, who: 'soldier' }] } })).toBeUndefined();
		expect(step({ invidHits: [{ who: 'enforcer', at: beside, damage: 20 }] })).toBeUndefined();
		// Nor for one of the pilot's far away.
		expect(step({ carBlasts: [{ id: 1, at: off(s, 12) }] })).toBeUndefined();
	});

	it('are off the street once they have gone, and what was left to salvage in one with it', () => {
		const s = station();
		const place = rules.scrap!.places.findIndex(
			(p) => 'part' in p && p.part.kind === 'pump' && p.building === s.building
		);
		const run = placePilot(begin(), rules, FAR, 0);
		expect(SCRAP_CODE.partNow(run, rules, place)?.kind).toBe('pump');
		const near = (r: Run, { prop: p }: GasStation['pumps'][number]) => {
			rules.street!.stand(r.street, r.clock);
			return rules
				.foot!.world.near(p.x, p.z, 0.1, p.y + 0.5, p.y + 1)
				.some((b) => Math.hypot(b.center.x - p.x, b.center.z - p.z) < 0.5);
		};
		expect(s.pumps.map((p) => near(run, p))).toEqual([true, true]);
		const gone = play(lit(run), 1500).at(-1)!.run;
		expect(s.pumps.map((p) => near(gone, p))).toEqual([false, false]);
		expect(SCRAP_CODE.partNow(gone, rules, place)).toBeNull();
		// Down, it is had from the edge of the rubble, as a house's is.
		const down = play(gone, 9000).at(-1)!.run;
		expect(SCRAP_CODE.partNow(down, rules, place)?.kind).toBe('rubble');
		expect(blew(play(down, 1000))).toEqual([]);
	});

	it('are buried, unblown, by a station that something else brought down', () => {
		const s = station();
		const other = rulesOf(`${ON}&shotruin=${s.building}:falling`);
		const run = placePilot(begin(other), other, FAR, 0);
		const steps = play(run, 9000, STILL, other);
		expect(falls(steps)).toEqual([{ kind: 'fall', building: s.building }]);
		expect(blew(steps)).toEqual([]);
		expect(steps.at(-1)!.run.pumps?.[pumpId(0, 0)]?.gone).toBe(true);
		expect(steps.at(-1)!.run.pumps?.[pumpId(0, 1)]?.gone).toBe(true);
	});

	it('go the same on the server, as plain data, and are told to everybody', () => {
		const start = { from: 'deck', speed: 0, stages: [] } as const;
		expect(rules.pumps?.code.pumpsGo).toBeDefined();
		const built = createLocalServer({ guardian: code, city: buildCityRules });
		built.receive({ kind: 'world', world: dataOf(5, ON) });
		expect(built.rules!.pumps?.at).toHaveLength(2);
		const server = createLocalServer();
		createNetClient(createLoopback(server)).start(start, rules);
		const run = lit(before(14));
		const steps = play(run, 900);
		const k = steps.findIndex((q) => q.pumps?.blew);
		const told = stepEvents(SOLO, steps[k - 1]?.run ?? run, steps[k]!, rules);
		expect(told.filter((e) => e.kind === 'pumps')).toMatchObject([{ who: null }]);
		expect(jsonUnsafe(steps.at(-1)!.run.pumps)).toEqual([]);
		const view = viewOf(createWorld(steps.at(-1)!.run), SOLO, rules);
		expect(throughJson(view).pumps).toEqual(steps.at(-1)!.run.pumps);
	});
});
