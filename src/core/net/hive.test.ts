// The Invid hive (#4365, Experimental `?alphahives=on`) in a run's rules and in a shared
// world: the guards, the alarm, the flowers that hide you till it goes, and the waves
// that rise out of it.
import { describe, expect, it } from 'vitest';
import { pickAlphaHives } from '../earth/alphaHives';
import { riding, steps, STILL } from '../earth/armourSkid.checks';
import { inSky } from '../earth/arrivals';
import { HIVE, type Hive } from '../earth/hive';
import { outwards, RINGS } from '../earth/land';
import { openGroundOf } from '../earth/openGround';
import { scoutUp, type Scout } from '../earth/scout';
import { dataOf, townOf } from '../earth/scout.checks';
import { EXPERIMENTS } from '../experiments';
import { STEP_MS } from '../loop';
import { placePilot } from '../onfoot/placePilot';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import type { Run, RunRules } from '../run';
import { code, driving } from '../players/hands.checks';
import { buildCityRules } from './cityRules';
import { startRun } from './start';

const SEED = 5;
/** The rules of its town, by the switches `more`, the town laid by them too. */
const rulesOf = (seed: number, more = '') =>
	buildCityRules(dataOf(seed, more), code, { sim: townOf(seed, more).sim });
const ON = rulesOf(SEED, '&alphahives=on');
const WAVES = rulesOf(SEED, '&alphahives=on&at=chase&wave=2');
const OFF = rulesOf(SEED);

const begin = (rules: RunRules) => startRun(rules, { from: 'deck', speed: 0, stages: [] });
const s = (sec: number) => Math.round((sec * 1000) / STEP_MS);
const guards = (run: Run) => (run.scouts ?? []).filter((g) => g.hive);
const away = (h: Hive, p: { x: number; z: number }) => Math.hypot(p.x - h.x, p.z - h.z);
/** The hive of these rules; without one, the test fails here. */
function hiveOf(rules: RunRules): Hive {
	expect(rules.hive, 'the rules have a hive').toBeTruthy();
	return rules.hive!.at;
}
/** The flower of the hive's nearest its dome, and a spot between two of them out in the open. */
function spots(h: Hive) {
	const all = ON.flowers!.at.filter((p) => p.kind === 'hive');
	const flower = [...all].sort((a, b) => away(h, a) - away(h, b))[0]!;
	// Out past the crater, by the way in, off every flower.
	let bare = { x: 0, z: 0 };
	for (let r = HIVE.reach + 4; r < HIVE.reach + 60; r += 1) {
		const a = h.gaps[0]! + 0.35;
		const p = { x: h.x + Math.sin(a) * r, z: h.z + Math.cos(a) * r };
		if (all.every((f) => Math.hypot(f.x - p.x, f.z - p.z) > 9)) {
			bare = p;
			break;
		}
	}
	return { flower, bare };
}
/** A run with the pilot at `p` and one guard `off` m from them, looking straight at them. */
function watched(rules: RunRules, h: Hive, p: { x: number; z: number }, off = 12): Run {
	const run = placePilot(begin(rules), rules, { x: p.x, y: 0, z: p.z }, 0);
	const one = guards(run).find((g) => !g.kind)!;
	// Along the crater's ring, so that the dome is not between them.
	const [dx, dz] = [-(p.z - h.z), p.x - h.x];
	const l = Math.hypot(dx, dz);
	const at = { x: p.x + (dx / l) * off, y: 0, z: p.z + (dz / l) * off };
	const heading = Math.atan2(p.x - at.x, p.z - at.z);
	const guard: Scout = { ...one, position: at, heading, before: { position: at, heading } };
	return { ...run, scouts: [guard] };
}

describe('the Invid hive (#4365)', () => {
	it('is behind the one Alpha and hives switch, off by default', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'alphahives');
		expect(entry).toMatchObject({ label: 'Alpha and hives', kind: 'switch', tag: 'sim' });
		expect(['', '?alphahives=off', '?alphahives=on'].map(pickAlphaHives)).toEqual([
			false,
			false,
			true
		]);
		expect(OFF.hive ?? null).toBeNull();
		expect(begin(OFF)).not.toHaveProperty('hive');
		expect(hiveOf(ON).gaps.length).toBeGreaterThan(1);
	});

	it('has a few guards, Scouts and a Shock Trooper, that keep to the crater', () => {
		const h = hiveOf(ON);
		const run = begin(ON);
		const kinds = guards(run).map((g) => g.kind ?? 'scout');
		expect(kinds.filter((k) => k === 'scout').length).toBeGreaterThan(1);
		expect(kinds).toContain('shockTrooper');
		const after = steps(run, [[s(60), STILL]], ON).at(-1)!.run;
		for (const g of guards(after)) expect(away(h, g.position)).toBeLessThan(HIVE.reach + 25);
	});

	it('scores nothing for a guard, and needs none of them down to win a wave', () => {
		hiveOf(WAVES);
		const run = begin(WAVES);
		const hurt = (g: Scout): Scout => ({ ...g, health: { ...g.health, left: 0 } });
		const killed = { ...run, scouts: run.scouts!.map((g) => (g.hive ? hurt(g) : g)) };
		expect(guards(killed).length).toBeGreaterThan(0);
		const guardless = steps(killed, [[s(2), STILL]], WAVES).at(-1)!.run;
		expect(guardless.waves!.kills ?? 0).toBe(0);
		expect(guardless.waves!.phase).toBe('fighting');
		const won = { ...run, scouts: run.scouts!.map((g) => (g.hive ? g : hurt(g))) };
		const after = steps(won, [[s(2), STILL]], WAVES).at(-1)!.run;
		expect(guards(after).filter(scoutUp).length).toBeGreaterThan(0);
		expect(after.waves!.phase).toBe('quiet');
	});

	it('is set off by an engine near by, brings the guards, and settles once you stay away', () => {
		const h = hiveOf(ON);
		const a = h.gaps[0]!;
		const near = HIVE.reach + 15;
		const at = { x: h.x + Math.sin(a) * near, z: h.z + Math.cos(a) * near };
		const ride = { ...riding(ON, at.x, at.z, a, 3), scouts: begin(ON).scouts! };
		expect(ride.hive?.alarm ?? null).toBeNull();
		const loud = steps(ride, [[2, STILL]], ON).at(-1)!.run;
		expect(loud.hive?.alarm).toBeTruthy();
		const came = steps(loud, [[s(4), STILL]], ON).at(-1)!.run;
		expect(guards(came).some((g) => g.alert.state !== 'unaware')).toBe(true);
		const gone = placePilot({ ...loud, scouts: [] }, ON, { x: 0, y: 0, z: 0 }, 0);
		const waits = steps(gone, [[s(HIVE.calmMs / 1000 - 2), STILL]], ON).at(-1)!.run;
		expect(waits.hive!.alarm).toBeTruthy();
		expect(steps(waits, [[s(4), STILL]], ON).at(-1)!.run.hive!.alarm).toBeNull();
	});

	it('hides you in its flowers while it is calm, and not once it is alarmed', () => {
		const h = hiveOf(ON);
		const { flower, bare } = spots(h);
		const open = steps(watched(ON, h, bare), [[s(3), STILL]], ON).at(-1)!.run;
		expect(open.hive?.alarm, 'seen in the open').toBeTruthy();

		const hid = watched(ON, h, flower);
		const calm = steps(hid, [[s(3), STILL]], ON).at(-1)!.run;
		expect(calm.hive?.alarm ?? null).toBeNull();
		expect(calm.scouts![0]!.alert.state).toBe('unaware');
		expect(
			ON.flowers!.code.shelterNow(calm, ON)?.(calm.scouts![0]!.position, calm.foot!.position)
		).toBe(true);

		// Set off where they are, as a shot of theirs would.
		const set = { at: flowerAt(flower), ms: 0, quietMs: 0 };
		const found = steps({ ...hid, hive: { alarm: set } }, [[s(3), STILL]], ON).at(-1)!.run;
		expect(found.scouts![0]!.alert.state).toBe('spotted');
		const shelter = ON.flowers!.code.shelterNow(found, ON);
		expect(shelter?.(found.scouts![0]!.position, flowerAt(flower)) ?? false).toBe(false);
	});

	it('grows no pod to pull', () => {
		const h = hiveOf(ON);
		const { flower } = spots(h);
		const run = placePilot(begin(ON), ON, { x: flower.x, y: 0, z: flower.z - 2 }, 0);
		expect(ON.flowers!.code.pullOffer({ ...run, scouts: [] }, ON)).toBeNull();
	});

	it('sends every wave up out of its crown, to come down on the sand outside the ruins', () => {
		const h = hiveOf(WAVES);
		const run = begin(WAVES);
		const wave = (r: Run) => r.scouts!.filter((g) => !g.guest);
		expect(wave(run).length).toBeGreaterThan(1);
		for (const g of wave(run)) {
			expect(inSky(g)).toBe(true);
			expect(away(h, g.position)).toBeLessThan(6);
		}
		const up = steps(run, [[s(3), STILL]], WAVES).at(-1)!.run;
		wave(up).forEach((g, k) => expect(g.position.y).toBeGreaterThan(wave(run)[k]!.position.y + 20));
		const down = steps(up, [[s(31), STILL]], WAVES).at(-1)!.run;
		for (const g of wave(down)) {
			expect(inSky(g)).toBe(false);
			expect(outwards(g.position.x, g.position.z)).toBeGreaterThan(RINGS.sand[0]);
		}
	});

	it('goes the very same in a shared world, over the wire', () => {
		const h = hiveOf(ON);
		const { bare } = spots(h);
		let alone = watched(ON, h, bare);
		let world = joinWorld(createWorld(alone, SOLO), 'ben', begin(ON));
		for (let k = 0; k < s(3); k++) {
			alone = steps(alone, [[1, STILL]], ON)[0]!.run;
			world = stepWorld(world, { [SOLO]: STILL, ben: STILL }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
		}
		expect(alone.hive?.alarm).toBeTruthy();
		expect(seatOf(world, 'ben').hive?.alarm).toBeTruthy();
		expect(seatOf(world, SOLO).hive).toEqual(seatOf(world, 'ben').hive);
	});
});

// The raid (#4366).

/** The hive's own canisters still lying in it. */
const cans = (run: Run) =>
	(run.hand?.dropped ?? []).filter(
		({ item }) => item.kind === 'cell' && (item as { hive?: number }).hive !== undefined
	);
/** Where the first of them lies; with none, the test fails here. */
function firstCan(run: Run): { x: number; z: number } {
	expect(cans(run).length, 'canisters in the hive').toBeGreaterThan(0);
	return cans(run)[0]!.at;
}
/** Where they are, riding or thrown off it. */
const body = (run: Run) => run.drive ?? run.foot!.position;
/** `run` with the pilot on foot at `p`, and nobody else about. */
const stood = (run: Run, rules: RunRules, p: { x: number; z: number }): Run => ({
	...placePilot(run, rules, { x: p.x, y: 0, z: p.z }, 0),
	scouts: []
});
/** The pilot goes from can to can, `many` of them. */
function takes(run: Run, rules: RunRules, many: number): Run {
	for (const c of cans(run).slice(0, many))
		run = steps(stood(run, rules, c.at), [[s(0.5), STILL]], rules).at(-1)!.run;
	return run;
}
/** Nobody of the wave's left up. */
const beaten = (run: Run): Run => ({
	...run,
	scouts: run.scouts!.map((g) => (g.hive ? g : { ...g, health: { ...g.health, left: 0 } }))
});

describe('a raid on the hive (#4366)', () => {
	it('has fifteen canisters in plain sight round the chamber, and none of them is the town’s', () => {
		const h = hiveOf(ON);
		const run = begin(ON);
		expect(cans(run)).toHaveLength(15);
		for (const c of cans(run)) expect(away(h, c.at)).toBeLessThan(38);
		const town = (r: Run) => r.hand!.dropped.filter((d) => d.item.kind === 'cell').length;
		expect(town(run) - 15).toBe(town(begin(OFF)));
		expect(cans(begin(OFF))).toHaveLength(0);
	});

	it.each([0, 1])('lets the Cyclone in by way %i, and out again', (k) => {
		const h = hiveOf(ON);
		const a = h.gaps[k]!;
		const at = (r: number) => ({ x: h.x + Math.sin(a) * r, z: h.z + Math.cos(a) * r });
		const start = riding(ON, at(56).x, at(56).z, a + Math.PI, 10);
		const inside = steps(start, [[s(2.5), driving]], ON).at(-1)!.run;
		expect(away(h, body(inside))).toBeLessThan(38);
		expect(inside.death.mia).toBeNull();
		const back = steps(riding(ON, at(30).x, at(30).z, a, 10), [[s(2.5), driving]], ON);
		expect(away(h, body(back.at(-1)!.run))).toBeGreaterThan(46);
	});

	it('sends you home with three canisters and a full tank, and no more', () => {
		hiveOf(WAVES);
		const run = takes(begin(WAVES), WAVES, 5);
		expect(run.cells!.belt).toBe(9);
		expect(cans(run)).toHaveLength(12);
		const h = hiveOf(WAVES);
		const c = firstCan(run);
		const ride = riding(WAVES, c.x, c.z, 0, 0);
		const low = { ...ride, hive: run.hive!, hand: run.hand!, tank: { level: 4, max: 10 } };
		const full = steps(low, [[s(0.5), STILL]], WAVES).at(-1)!.run;
		expect(full.tank!.level).toBeGreaterThan(6.5);
		expect(full.tank!.level).toBeLessThanOrEqual(10);
		expect(cans(full).length).toBeLessThan(12);
		expect(cans(full).length).toBeGreaterThanOrEqual(10);
		expect(away(h, c)).toBeLessThan(40);
	});

	it('is set off by the first canister taken', () => {
		const run = stood(begin(ON), ON, firstCan(begin(ON)));
		expect(run.hive!.alarm).toBeNull();
		expect(steps(run, [[s(0.5), STILL]], ON).at(-1)!.run.hive!.alarm).toBeTruthy();
	});

	it('refills when a wave is beaten, and never with time', () => {
		hiveOf(WAVES);
		const robbed = { ...takes(begin(WAVES), WAVES, 3), scouts: begin(WAVES).scouts! };
		expect(cans(robbed)).toHaveLength(12);
		const far = placePilot(robbed, WAVES, { x: 0, y: 0, z: 0 }, 0);
		const won = steps(beaten(far), [[s(1), STILL]], WAVES).at(-1)!.run;
		expect(won.waves!.phase).toBe('quiet');
		expect(cans(won)).toHaveLength(15);
		// Ten minutes, with the wave still out there.
		let run: Run = { ...far, scouts: [] };
		for (let t = 0; t < s(600); t += s(60)) run = steps(run, [[s(60), STILL]], WAVES).at(-1)!.run;
		expect(cans(run)).toHaveLength(12);
	}, 60_000);

	it('sends more guards the longer you stay, up to a few, and none for nobody', () => {
		const h = hiveOf(WAVES);
		const inside = stood(begin(WAVES), WAVES, h);
		const safe = (run: Run, sec: number) => {
			// Nobody gets to lay a claw on them: only how many come is looked at.
			for (let t = 0; t < s(sec); t++) {
				run = steps(run, [[1, STILL]], WAVES)[0]!.run;
				run = {
					...run,
					scouts: run.scouts!.map((g) => ({ ...g, position: g.before.position }))
				};
			}
			return run;
		};
		const soon = guards(safe(inside, 2)).length;
		const later = safe(inside, 30);
		expect(soon).toBe(0);
		expect(guards(later).length).toBeGreaterThan(1);
		for (const g of guards(later)) {
			expect(g.guest).toBe(true);
			// From outside, by the way you have to leave: never out of thin air in front of you.
			expect(away(h, g.before.position)).toBeGreaterThan(HIVE.dome.half);
		}
		expect(guards(safe(later, 120)).length).toBeLessThanOrEqual(8);
		const outside = { x: h.x + 140, z: h.z };
		expect(guards(safe(stood(begin(WAVES), WAVES, outside), 30))).toHaveLength(0);
	}, 60_000);

	it('counts none of those toward the wave or the score', () => {
		const h = hiveOf(WAVES);
		const wave = begin(WAVES).scouts!.filter((g) => !g.hive);
		const run = steps(stood(begin(WAVES), WAVES, h), [[s(21), STILL]], WAVES).at(-1)!.run;
		expect(guards(run).length).toBeGreaterThan(0);
		const dead = guards(run).map((g) => ({ ...g, health: { ...g.health, left: 0 } }));
		const shot = { ...run, scouts: [...wave, ...dead] };
		const after = steps(shot, [[s(2), STILL]], WAVES).at(-1)!.run;
		expect(after.waves!.kills ?? 0).toBe(0);
		expect(after.waves!.worth ?? 0).toBe(0);
		expect(after.waves!.phase).toBe('fighting');
	});

	it('lets its guards in by the big way, and not by the low one', () => {
		const h = hiveOf(ON);
		const ground = openGroundOf(ON.scouts!.world.layout, ON.scouts!.world.world);
		const out = (k: number) => ({
			x: h.x + Math.sin(h.gaps[k]!) * 52,
			z: h.z + Math.cos(h.gaps[k]!) * 52
		});
		expect(ground.straight(out(0), h)).toBe(true);
		expect(ground.straight(out(1), h)).toBe(false);
		for (const k of [1, 2]) {
			const end = ground.way(out(k), h).at(-1)!;
			expect(away(h, end)).toBeLessThan(1);
		}
	});

	it('has the town’s own canisters come back more slowly from wave four', () => {
		const first = (word: string) => {
			const rules = rulesOf(SEED, `&alphahives=on&at=chase&wave=${word}`);
			hiveOf(rules);
			const run = begin(rules);
			const was = run.cells!.nextMs;
			return was - steps({ ...run, scouts: [] }, [[60, STILL]], rules).at(-1)!.run.cells!.nextMs;
		};
		expect(first('4')).toBeGreaterThan(0);
		expect(first('4')).toBeLessThan(first('3') * 0.7);
	});

	it('is one hive for everybody in a shared world, over the wire', () => {
		hiveOf(ON);
		const run = begin(ON);
		let world = joinWorld(
			createWorld(stood(run, ON, firstCan(run)), SOLO),
			'ben',
			stood(run, ON, { x: 0, z: 0 })
		);
		for (let k = 0; k < s(1); k++) {
			world = stepWorld(world, { [SOLO]: STILL, ben: STILL }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
		}
		expect(seatOf(world, SOLO).cells!.belt).toBe(3);
		expect(seatOf(world, 'ben').cells!.belt).toBe(0);
		expect(cans(seatOf(world, 'ben'))).toHaveLength(14);
		expect(seatOf(world, 'ben').hive).toEqual(seatOf(world, SOLO).hive);
		expect(seatOf(world, 'ben').hive!.alarm).toBeTruthy();
	});
});

const flowerAt = ({ x, z }: { x: number; z: number }) => ({ x, y: 0, z });
