// The gas stations' pumps in a run (#4019, for everyone since #4345): shot as the game shoots them, through `stepRun`.
import { describe, expect, it } from 'vitest';
import { groundTop } from '../city/ground';
import { enforcerAt, FRESH } from '../earth/enforcer';
import { GAS_PUMPS, pickGasPumps, pumpId, type GasStation } from '../earth/gasPumps';
import { SCRAP_CODE } from '../earth/scrapStep';
import type { Disc } from '../earth/invidDiscs';
import { MINE } from '../earth/mines';
import { scoutAt, scoutUp, type Scout } from '../earth/scout';
import { SOLDIER, soldierAt } from '../earth/soldier';
import { dataOf, townOf } from '../earth/scout.checks';
import { trooperAt } from '../earth/trooper';
import { experimentSearch, EXPERIMENTS, loadExperiments } from '../experiments';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { placePilot } from '../onfoot/placePilot';
import { stepEvents } from '../players/events';
import { code, hands } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld, withSeat } from '../players/world';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { buildCityRules } from './cityRules';
import { jsonUnsafe, throughJson } from './json.checks';
import { createLocalServer } from './server';
import { startRun } from './start';
import { createLoopback, createNetClient } from './transport';
import { viewOf } from './view';

/** An old link's word, or a stored pick's (#4345): it asks for what everybody has. */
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
	it('blow at every station with a clean link, and at none with ?gaspumps=off (#4345)', () => {
		for (const seed of [1, 5, 9, 42]) {
			const [clean, wrecks] = [rulesOf('', seed), rulesOf('&gaspumps=off', seed)];
			expect(
				clean.pumps?.at.map((s) => s.pumps.length),
				`seed ${seed}`
			).toEqual([2, 2]);
			expect(wrecks.pumps ?? null).toBeNull();
		}
		expect(['', '?gaspumps=on', '?gaspumps=off', '?gaspumps=0'].map(pickGasPumps)).toEqual([
			...[true, true],
			...[false, false]
		]);
	});

	it('have no switch in Experimental any more, and a stored pick does no harm (#4345)', () => {
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('gaspumps');
		const stored = loadExperiments({
			getItem: () => JSON.stringify({ gaspumps: 'on' }),
			setItem: () => {}
		});
		expect(stored).toEqual({});
		expect(experimentSearch('', stored)).toBe('');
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

	it('go for a blast beside one, the pilot’s or the Invid’s, and for none far off (#4345)', () => {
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
		for (const who of [{}, { who: 'scout' as const }, { who: 'soldier' as const }]) {
			const [near, far] = [2, 12].map((d) => ({ id: 1, at: off(s, d), ...who }));
			expect(step({ carBlasts: [near!] })).toBeDefined();
			expect(step({ street: { blasts: [near!] } })).toBeDefined();
			expect(step({ carBlasts: [far!] })).toBeUndefined();
			expect(step({ street: { blasts: [far!] } })).toBeUndefined();
		}
		// A claw on the wall there is no shot, and no blast.
		expect(step({ invidHits: [{ who: 'scout', at: beside, damage: 2 }] })).toBeUndefined();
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

	it('leave nothing of the station standing in its rubble, whatever brought it down, and say so once (#4411)', () => {
		const other = rulesOf(`${ON}&shotruin=${station().building}:falling`);
		const ways: [string, RunRules, (run: Run) => Run][] = [
			['its own pumps', rules, lit],
			['something else', other, (run) => run]
		];
		for (const [by, r, start] of ways) {
			const s = station(r);
			const solid = (run: Run) => {
				r.street!.stand(run.street, run.clock);
				return s.props
					.filter((p) =>
						r
							.foot!.world.near(p.x, p.z, 0.1, p.y + 0.5, p.y + 1)
							.some((b) => Math.hypot(b.center.x - p.x, b.center.z - p.z) < 0.5)
					)
					.map((p) => p.item);
			};
			const run = placePilot(begin(r), r, FAR, 0);
			expect(solid(run), by).toContain('salvage/air-station');
			const steps = play(start(run), 9000, STILL, r);
			expect(falls(steps), by).toEqual([{ kind: 'fall', building: s.building }]);
			expect(solid(steps.at(-1)!.run), by).toEqual([]);
			expect(
				steps.flatMap((q) => q.pumps?.buried ?? []),
				by
			).toEqual([0]);
		}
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

const { world: ground } = rules.scouts!;
/** The heart of the first pump, and a spot `aside` m to one side of it: level with it, and clear of the second. */
function mark(aside = 0): Vec3 {
	const [a, b] = station().pumps;
	const [x, z] = [b!.prop.x - a!.prop.x, b!.prop.z - a!.prop.z];
	const d = Math.hypot(x, z);
	const { center } = a!.box;
	return { x: center.x + (z / d) * aside, y: center.y, z: center.z - (x / d) * aside };
}
/** From `far` m off the pump, and over `aside` with it, so that what goes astray goes by. */
function lined(far: number, aside: number) {
	const to = mark(aside);
	const [out, heart] = [off(station(), far), mark()];
	const from = { x: out.x + to.x - heart.x, y: to.y, z: out.z + to.z - heart.z };
	const long = Math.hypot(to.x - from.x, to.z - from.z);
	return { from, to, dir: { x: (to.x - from.x) / long, y: 0, z: (to.z - from.z) / long } };
}
/** A run with the pilot far away and `scouts` there; always one Scout at the least, a long way off. */
const among = (scouts: readonly Scout[] = [], more: Partial<Run> = {}): Run => ({
	...placePilot(begin(), rules, FAR, 0),
	scouts: [scoutAt(ground, { x: 0, z: 0 }, 0, 99), ...scouts],
	...more
});
/** `n` discs on their way, one behind another. */
const discs = (n: number, aside: number, who?: Disc['who']): Disc[] =>
	Array.from({ length: n }, (_, k) => {
		const { from, dir } = lined(4 + k, aside);
		const disc = { id: `t:${k}`, from, dir, side: 0 as const, ageMs: 0, beforeMs: 0 };
		return who ? { ...disc, who } : disc;
	});
/** A Soldier each whose laser goes on the next step or so. */
const lasers = (n: number, aside: number): Scout[] =>
	Array.from({ length: n }, (_, k) => {
		const { from, to } = lined(9 + 2 * k, aside);
		const s = soldierAt(ground, from, facing(from, to), k + 1);
		const ms = SOLDIER.laser.aimMs - 20;
		return { ...s, soldier: { ...s.soldier!, laser: { phase: 'aim' as const, ms, at: to } } };
	});
/** An Enforcer with its beam just on. */
const beaming = (aside: number): Scout => {
	const { from, to } = lined(30, aside);
	const s = enforcerAt(ground, from, 0, 1);
	const heading = facing(s.position, to);
	const aim = { ...to, y: 0 };
	return { ...s, heading, enforcer: { ...FRESH, phase: 'beam', aim } };
};
/** A Royal Command Battloid's missile, coming down `far` m off the pump. */
const missile = (far: number): NonNullable<Run['swarm']>[number] => {
	const aim = off(station(), far);
	const from = { ...aim, y: aim.y + 3 };
	const at = { at: from, before: from, from, dir: { x: 0, y: -1, z: 0 }, aim };
	return { id: 'm:0', by: 98, nth: 0, ...at, ageMs: 500, blind: true };
};
const first = pumpId(0, 0);
const ENOUGH = GAS_PUMPS.hits;

describe('the gas pumps and the Invid’s fire (#4345)', () => {
	it.each<[string, (n: number, aside: number) => Run]>([
		['a Soldier’s laser', (n, aside) => among(lasers(n, aside))],
		[
			'the discs of a Shock Trooper, or an Enforcer’s chin',
			(n, aside) => among([], { discs: discs(n, aside) })
		],
		['a Scout’s discs', (n, aside) => among([], { discs: discs(n, aside, 'scout') })],
		['a Royal’s gun', (n, aside) => among([], { discs: discs(n, aside, 'royalCommand') })]
	])('go for enough hits of %s, and for no fewer, and none that goes by', (_, shot) => {
		const hit = play(shot(ENOUGH, 0), 1500);
		expect(blew(hit).map((b) => b.id)).toEqual([first, pumpId(0, 1)]);
		const short = play(shot(ENOUGH - 1, 0), 1500);
		expect(blew(short)).toEqual([]);
		expect(short.at(-1)!.run.pumps).toEqual({ [first]: { hits: ENOUGH - 1 } });
		const astray = play(shot(ENOUGH, 1.6), 1500);
		expect(astray.at(-1)!.run.pumps).toBeUndefined();
	});

	it('go for an Enforcer’s beam on one, and not for one that goes by', () => {
		const on = play(among([beaming(0)]), 1500);
		expect(on.some((s) => s.scouts?.heavy?.beam)).toBe(true);
		expect(blew(on).map((b) => b.id)).toEqual([first, pumpId(0, 1)]);
		const by = play(among([beaming(4)]), 1500);
		expect(by.some((s) => s.scouts?.heavy?.beam)).toBe(true);
		expect(by.at(-1)!.run.pumps).toBeUndefined();
	});

	it('go for each of two Enforcers’ beams, whichever of them fired last', () => {
		const other = { ...beaming(4), id: 2 };
		for (const two of [
			[beaming(0), other],
			[other, beaming(0)]
		])
			expect(blew(play(among(two), 300)).map((b) => b.id)).toEqual([first]);
	});

	it('go for a Royal’s missile that bursts beside one, and not for one far off', () => {
		const near = play(among([], { swarm: [missile(2)] }), 1500);
		expect(near.flatMap((s) => s.scouts?.bursts ?? [])).toHaveLength(1);
		expect(blew(near).map((b) => b.id)).toEqual([first, pumpId(0, 1)]);
		const wide = play(among([], { swarm: [missile(12)] }), 1500);
		expect(wide.flatMap((s) => s.scouts?.bursts ?? [])).toHaveLength(1);
		expect(wide.at(-1)!.run.pumps).toBeUndefined();
	});

	it('kill a Scout beside one that the Invid set off, hurt a bigger one, and leave one out of reach', () => {
		const near = [
			scoutAt(ground, off(station(), 3), 0, 1),
			trooperAt(ground, off(station(), 7), 0, 2, true),
			scoutAt(ground, off(station(), MINE.reach + 4), 0, 3)
		];
		const steps = play(among(near, { discs: discs(ENOUGH, 0) }), 1500);
		const k = steps.findIndex((s) => s.pumps?.blew);
		expect(k, 'their own discs set it off').toBeGreaterThan(0);
		const of = (run: Run, id: number) => run.scouts!.find((s) => s.id === id)!;
		const now = steps[k]!.run;
		expect(scoutUp(of(now, 1))).toBe(false);
		expect(scoutUp(of(now, 2))).toBe(true);
		expect(of(now, 2).health.left).toBeLessThan(near[1]!.health.left);
		expect(of(now, 3).health).toEqual(near[2]!.health);
	});
});

describe('the gas pumps in a shared world (#4345)', () => {
	/** Ada far away, Ben `far` m to one side of the pump, or the other way about; the pump about to take the Invid's discs. */
	const shared = (far: number, benNear: boolean) => {
		const spot = mark(far);
		const at = { ...spot, y: groundTop(sim.layout, spot.x, spot.z) };
		const near = placePilot(begin(), rules, at, 0);
		const away = { ...placePilot(begin(), rules, FAR, 0) };
		const fired = { scouts: among().scouts!, discs: discs(ENOUGH, 0) };
		const [ada, ben] = benNear ? [away, near] : [near, away];
		return joinWorld(createWorld({ ...ada, ...fired }, 'ada'), 'ben', ben);
	};
	const go = (world: ReturnType<typeof shared>, ms: number) => {
		let blasts = 0;
		for (let t = 0; t < ms / STEP_MS; t++) {
			const out = stepWorld(world, { ada: STILL, ben: STILL }, rules);
			world = out.world;
			blasts += out.events.filter((e) => e.kind === 'pumps' && e.said.blew).length;
		}
		return { world, blasts };
	};
	const lost = (world: ReturnType<typeof shared>) =>
		['ada', 'ben'].filter((id) => world.players[id]!.mia);

	it('go once for all, and kill whoever is beside one, whichever of them that is', () => {
		for (const benNear of [false, true]) {
			const { world, blasts } = go(shared(4.5, benNear), 1500);
			expect(blasts).toBe(2);
			expect(lost(world)).toEqual([benNear ? 'ben' : 'ada']);
		}
		expect(lost(go(shared(14, true), 1500).world)).toEqual([]);
	});

	it('bring the station down on whoever is under it, whoever that is', () => {
		for (const id of ['ada', 'ben']) {
			const { world, blasts } = go(shared(14, true), 1500);
			expect(blasts).toBe(2);
			const mid = middle(station());
			const at = { ...mid, y: groundTop(sim.layout, mid.x, mid.z) };
			const in_ = withSeat(world, id, placePilot(seatOf(world, id), rules, at, 0));
			expect(lost(go(in_, 9000).world)).toEqual([id]);
		}
	});
});
