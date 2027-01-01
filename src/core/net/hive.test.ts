// The Invid hive (#4365, Experimental `?alphahives=on`) in a run's rules and in a shared
// world: the guards, the alarm, the flowers that hide you till it goes, and the waves
// that rise out of it.
import { describe, expect, it } from 'vitest';
import { pickAlphaHives } from '../earth/alphaHives';
import { riding, steps, STILL } from '../earth/armourSkid.checks';
import { inSky } from '../earth/arrivals';
import { HIVE, type Hive } from '../earth/hive';
import { outwards, RINGS } from '../earth/land';
import { scoutUp, type Scout } from '../earth/scout';
import { dataOf, townOf } from '../earth/scout.checks';
import { EXPERIMENTS } from '../experiments';
import { STEP_MS } from '../loop';
import { placePilot } from '../onfoot/placePilot';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import type { Run, RunRules } from '../run';
import { code } from '../players/hands.checks';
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

const flowerAt = ({ x, z }: { x: number; z: number }) => ({ x, y: 0, z });
