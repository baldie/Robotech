// Every wave from the second comes down out of the sky (#3431).
import { describe, expect, it } from 'vitest';
import { RUIN, RUIN_STAGES } from '../city/ruin';
import { createAlert } from '../guide/alert';
import { placePilot } from '../onfoot/placePilot';
import { endlessRun, stepRun, type Run, type RunRules } from '../run';
import { hands } from '../players/hands.checks';
import { ARRIVALS, inSky, shapesOf } from './arrivals';
import { enforcerGround } from './enforcerWay';
import { call } from './invidOrders';
import { outwards } from './land';
import { openGroundOf } from './openGround';
import { scoutAt, scoutUp, type Scout } from './scout';
import { skyOf } from './scoutFly';
import { soldierGround } from './soldier';
import { apart } from './scout.checks';
import { heightAt, landsAt, openSand, SKYFALL } from './skyfall';
import { kill, play, skyRules, skyRun, untilDown } from './skyfall.checks';
import { stormDepth } from './storm';
import { tremorShake } from './tremors';
import { invidCount } from './waveCounts';

const third = skyRules(5, '&wave=3');
const crowd = skyRules(5, '&wave=8&bigger=waves');
const up = (run: Run) => (run.scouts ?? []).filter(scoutUp);
const spots = (run: Run) => (run.cars ?? []).map(({ x, z }) => ({ x, z }));

/** Bring `house` down with mines via `stepRun`, using only the game's own rules. */
function fellHouse(run: Run, rules: RunRules, house: number): Run {
	const { lot } = rules.scouts!.world.layout.buildings[house]!;
	const wallMine = { x: (lot.x0 + lot.x1) / 2, y: 0, z: lot.z0 - 1 };
	const blast = (r: Run, n: number): Run => ({
		...r,
		mines: {
			held: false,
			set: Array.from({ length: n }, (_, id) => ({
				id,
				at: wallMine,
				yaw: 0,
				setAt: r.clock,
				goesAt: r.clock
			})),
			next: n
		}
	});
	const wounded = play(blast(run, 10), RUIN_STAGES.floorS + 0.2, rules);
	const felled = play(blast(wounded, 2), RUIN.rumbleS + 1, rules);
	expect(rules.ruins!.fallen(house)).toBe(true);
	return felled;
}

/** Count `world.boxes.filter` calls made while `fn` runs (every openGround/sky/soldier/enforcer ground rebuild calls it). */
function countGroundBuilds<T>(
	rules: RunRules,
	fn: () => T
): { readonly builds: number; readonly result: T } {
	const boxes = rules.scouts!.world.world.boxes;
	const orig = boxes.filter;
	let builds = 0;
	boxes.filter = function (this: typeof boxes, ...args: Parameters<typeof orig>) {
		builds++;
		return orig.apply(this, args);
	} as typeof boxes.filter;
	try {
		const result = fn();
		return { builds, result };
	} finally {
		boxes.filter = orig;
	}
}

describe('a wave out of the sky (#3431)', () => {
	it('starts as so many lights high up, on two sides, and none out in the storm', () => {
		const run = skyRun(third);
		expect(up(run)).toHaveLength(invidCount(2));
		for (const s of up(run)) {
			expect(inSky(s)).toBe(true);
			expect(s.position.y).toBeGreaterThan(200);
			expect(stormDepth(s.position.x, s.position.z)).toBe(0);
		}
		const ways = up(run).map((s) => Math.atan2(s.position.x, s.position.z));
		const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
		const near = ways.filter((w) => off(w, ways[0]!) < 0.4);
		expect(near).toHaveLength(invidCount(2) / 2);
		for (const w of ways) if (!near.includes(w)) expect(off(w, ways[0]!)).toBeGreaterThan(1);
	});

	it('comes down on open sand, clear of the player and each other, sinking all the way and never jumping', () => {
		const run = skyRun(crowd, { x: -170, z: 0 });
		const { downs, left } = untilDown(run, crowd, (now) => {
			for (const s of up(now)) {
				if (!inSky(s)) continue;
				const { position: a } = s.before;
				const { position: b } = s;
				expect(b.y).toBeLessThanOrEqual(a.y);
				expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.7);
			}
		});
		expect(left).toBe(0);
		expect(downs).toHaveLength(invidCount(7));
		downs.forEach((d, i) => {
			expect(d.at).toBeGreaterThan(20);
			expect(openSand(crowd, spots(d.run), d), JSON.stringify([d.x, d.z])).toBe(true);
			expect(outwards(d.x, d.z)).toBeGreaterThan(335);
			expect(stormDepth(d.x, d.z)).toBe(0);
			expect(apart(d, d.run.foot!.position)).toBeGreaterThan(SKYFALL.clear);
			for (const e of downs.slice(i + 1)) expect(apart(d, e)).toBeGreaterThan(SKYFALL.apart - 1);
		});
	});

	it('knows nothing of the player as it lands, whatever they do in plain view of it', () => {
		// Out on the sand, right between the two bunches, an Invid dying of their shots included.
		const at = { x: 150, z: 200 };
		const { downs } = untilDown(skyRun(crowd, at), crowd);
		expect(downs).toHaveLength(invidCount(7));
		for (const d of downs) {
			const s = d.run.scouts!.find((o) => o.id === d.id)!;
			expect(s.alert).toEqual(createAlert());
			expect([s.told, s.mind.felt, s.mind.search]).toEqual([undefined, undefined, undefined]);
		}
		// The same way down wherever they are, so long as nobody is under it.
		const paths = [at, { x: 0, z: 0 }].map((spot) => {
			const run = placePilot(skyRun(crowd), crowd, { ...spot, y: 0 }, 0);
			return play(run, 20, crowd).scouts!.map((s) => s.position);
		});
		expect(paths[0]).toEqual(paths[1]);
	});

	it('comes down somewhere else when you are where it was going to', () => {
		const run = skyRun(third);
		const to = landsAt(up(run)[0]!);
		expect(to).not.toBeNull();
		const { downs } = untilDown(placePilot(run, third, { ...to!, y: 0 }, 0), third);
		expect(downs).toHaveLength(invidCount(2));
		for (const d of downs) {
			expect(apart(d, d.run.foot!.position)).toBeGreaterThan(SKYFALL.clear - 1);
			expect(openSand(third, spots(d.run), d)).toBe(true);
		}
	});

	it('can be shot out of the sky: one that is hit falls, and counts', () => {
		for (const [rules, kind] of [
			[third, undefined],
			[crowd, 'soldier']
		] as const) {
			const high = play(skyRun(rules), 24, rules);
			const s = up(high).find((o) => o.kind === kind)!;
			expect(inSky(s)).toBe(true);
			// Not enough to kill it on its feet.
			const hit = play(kill(high, rules, s.id, 0.25), 0.05, rules);
			const now = (run: Run): Scout => run.scouts!.find((o) => o.id === s.id)!;
			expect(scoutUp(now(hit))).toBe(false);
			expect(hit.waves!.kills).toBe(1);
			const later = play(hit, 1, rules);
			const steady = s.position.y - now(play(high, 1, rules)).position.y;
			expect(s.position.y - now(later).position.y).toBeGreaterThan(steady);
			const still = now(play(later, 8, rules));
			expect(still.position.y).toBeLessThan(2);
			expect(still.flight ?? still.drop).toBeUndefined();
		}
	});

	it('drops an Enforcer shot dead on its way down, shakes the ground on impact, and clears drop (#3773)', () => {
		const tenth = skyRules(5, '&wave=10&bigger=waves');
		const mid = play(skyRun(tenth), 25, tenth);
		const low = play(mid, 12, tenth);
		const enforcerIn = (run: Run): Scout => run.scouts!.find((o) => o.kind === 'enforcer')!;

		// Tough: a chip does not bring it down.
		const chipped = play(kill(mid, tenth, enforcerIn(mid).id, 0.25), 0.1, tenth);
		expect(scoutUp(enforcerIn(chipped))).toBe(true);
		expect(inSky(enforcerIn(chipped))).toBe(true);

		for (const [label, start, minY] of [
			['high (25 s)', mid, 100],
			['low (37 s)', low, 10]
		] as const) {
			const e = enforcerIn(start);
			expect(inSky(e), label).toBe(true);
			expect(e.position.y, label).toBeGreaterThan(minY);
			// Its body hitting the ground stands for the landing, once (#4167).
			const crashes: { readonly x: number; readonly y: number; readonly z: number }[] = [];
			const landTremors: number[] = [];
			const stepTremors: number[] = [];
			const heavySteps: number[] = [];
			const touched: { x: number; y: number; z: number }[] = [];
			const end = play(kill(start, tenth, e.id, e.health.max), 10, tenth, (step) => {
				for (const t of step.tremors ?? []) {
					if (t.who !== 'enforcer') continue;
					if (t.kind === 'land') landTremors.push(step.run.clock);
					if (t.kind === 'crash') crashes.push(t.at);
					if (t.kind === 'step') stepTremors.push(step.run.clock);
				}
				if (step.scouts?.heavy?.steps?.length) heavySteps.push(step.run.clock);
				for (const p of step.scouts?.touched ?? []) if (apart(p, e.position) < 1) touched.push(p);
			});
			const still = enforcerIn(end);
			expect(scoutUp(still), label).toBe(false);
			expect(still.fell, label).toBe(true);
			expect(end.waves!.kills, label).toBe(1);
			expect(still.position.y, label).toBeLessThan(2);
			expect(still.flight ?? still.drop, label).toBeUndefined();
			expect(crashes, label).toHaveLength(1);
			const [at] = crashes;
			expect(
				tremorShake({ ...at!, z: at!.z - 50 }, { kind: 'crash', who: 'enforcer', at: at! }),
				label
			).toBeGreaterThan(0);
			expect(landTremors, label).toEqual([]);
			expect(stepTremors, label).toEqual([]);
			expect(heavySteps, label).toEqual([]);
			expect(touched, label).toEqual([]);
		}
	});

	it('takes no orders on the way down', () => {
		const s = up(skyRun(third))[0]!;
		const by = { id: 99, rank: 2, position: { ...s.position, y: 0 } };
		expect(call([s], by)[0]).toBe(s);
		const stood = scoutAt(third.scouts!.world, s.position, 0, 7);
		expect(call([stood], by)[0]!.told).toBeDefined();
	});

	it('brings a Soldier down among the Scouts, that lands on its feet and walks in', () => {
		const run = skyRun(crowd, { x: 0, z: 560 });
		const chief = up(run).find((s) => s.kind === 'soldier')!;
		expect(inSky(chief)).toBe(true);
		expect(up(run).some((s) => !s.kind && apart(s.position, chief.position) < 25)).toBe(true);
		const { downs } = untilDown({ ...run, scouts: [chief] }, crowd);
		const down = downs[0]!.run;
		const landed = play(down, 1, crowd).scouts![0]!;
		expect(landed.flight).toBeUndefined();
		// Before it has rested enough to fly (#4163).
		const later = play(down, 18, crowd).scouts![0]!;
		expect(later.speed).toBeCloseTo(1.5, 1);
		const out = (s: Scout) => outwards(s.position.x, s.position.z);
		expect(out(landed) - out(later)).toBeGreaterThan(20);
	});

	it('is lights first, then shapes: no body till well on the way down, and all of them before they land', () => {
		const run = skyRun(third);
		expect(shapesOf(play(run, 8, third).scouts!)).toEqual([]);
		expect(shapesOf(play(run, 25, third).scouts!)).toHaveLength(invidCount(2));
	});

	it('says where each came down, for its dust and its thud', () => {
		let touched = 0;
		play(skyRun(third), 45, third, (step) => void (touched += step.scouts?.touched?.length ?? 0));
		expect(touched).toBe(invidCount(2));
	});

	it('leaves "Meet one now"’s guests out of the count: the second wave still brings its four (#3424)', () => {
		const rules = skyRules(5, '&bigger=soldier');
		const run = skyRun(rules, { x: 0, z: 560 });
		const first = up(run).find((s) => !s.guest)!;
		const guests = up(run).filter((s) => s.guest);
		expect(guests.length).toBeGreaterThan(2);
		const lull = play(kill(run, rules, first.id), 0.1, rules);
		const quiet: Run = { ...lull, waves: { ...lull.waves!, phase: 'quiet', phaseMs: 0 } };
		const next = stepRun(
			stepRun(quiet, hands({ ready: () => true }), rules).run,
			hands(),
			rules
		).run;
		expect(next.waves).toMatchObject({ index: 1, phase: 'fighting' });
		expect(up(next).filter((s) => !s.guest)).toHaveLength(invidCount(1));
		expect(up(next).filter((s) => s.guest)).toHaveLength(guests.length);
	});

	it('does not rebuild open ground or sky when a descending wave re-picks after a house has come down (#3774)', () => {
		const rules = skyRules(5, '');
		const world = rules.scouts!.world;
		const fallen = rules.ruins!.fallen;
		const first = up(skyRun(rules))[0]!;
		const lull = play(kill(skyRun(rules), rules, first.id), 0.1, rules);
		expect(lull.waves).toMatchObject({ index: 0, phase: 'quiet' });

		const afterFall = fellHouse(lull, rules, 2);
		const wave2 = stepRun(
			stepRun(afterFall, hands({ ready: () => true }), rules).run,
			hands(),
			rules
		).run;
		expect(wave2.waves).toMatchObject({ index: 1, phase: 'fighting' });
		// Step once in town so the fallen-house ground cache is warm, and warm skyOf too.
		const inTown = stepRun(wave2, hands(), rules).run;
		const skyBefore = skyOf(world.layout, world.world, fallen);
		const before = up(inTown).map((s) => landsAt(s)!);
		expect(before.every(Boolean)).toBe(true);
		const out = placePilot(inTown, rules, { ...before[0]!, y: 0 }, 0);

		const { builds, result: next } = countGroundBuilds(
			rules,
			() => stepRun(out, hands(), rules).run
		);
		const moved = up(next).filter((s, k) => apart(landsAt(s)!, before[k]!) > 1).length;
		expect(moved).toBeGreaterThan(0);
		expect(builds).toBe(0);
		expect(skyOf(world.layout, world.world, fallen)).toBe(skyBefore);
	});

	it('does not rebuild ground caches when a later wave arrives after a house has come down (#3774)', () => {
		const rules = skyRules(5, '&bigger=waves');
		const world = rules.scouts!.world;
		const fallen = rules.ruins!.fallen;
		let run = skyRun(rules);
		const clearToQuiet = (r: Run): Run => {
			const dead = up(r).reduce((acc, s) => kill(acc, rules, s.id, s.health.max), r);
			const after = play(dead, 0.1, rules);
			return after.waves!.phase === 'won' ? endlessRun(after) : after;
		};
		run = fellHouse(clearToQuiet(run), rules, 2);
		// Reach the lull before wave 19 (index 18), which spawns Scouts, Soldier, Shock Troopers, Enforcer and Royals.
		while (run.waves!.index < 17) {
			const fighting = stepRun(
				stepRun(run, hands({ ready: () => true }), rules).run,
				hands(),
				rules
			).run;
			run = clearToQuiet(fighting);
		}
		expect(run.waves).toMatchObject({ index: 17, phase: 'quiet' });
		openGroundOf(world.layout, world.world, fallen);
		soldierGround(world.layout, world.world, fallen);
		enforcerGround(world.layout, world.world, fallen);
		const skyBefore = skyOf(world.layout, world.world, fallen);

		const { builds, result: spawned } = countGroundBuilds(rules, () => {
			const r1 = stepRun(run, hands({ ready: () => true }), rules).run;
			return stepRun(r1, hands(), rules).run;
		});
		expect(spawned.waves).toMatchObject({ index: 18, phase: 'fighting' });
		const kinds = new Set(up(spawned).map((s) => s.kind ?? 'scout'));
		expect(kinds).toEqual(
			new Set(['scout', 'soldier', 'shockTrooper', 'enforcer', 'royalCommand'])
		);
		expect(builds).toBe(0);
		expect(skyOf(world.layout, world.world, fallen)).toBe(skyBefore);
	});
});

describe('how each of them arrives (#3431)', () => {
	it('is by its kind: the Enforcer last and brightest, a Shock Trooper gone into the sand, the Battloid still flying', () => {
		const { scout, soldier, shockTrooper, enforcer, royalCommand } = ARRIVALS;
		expect([scout, soldier, shockTrooper, enforcer, royalCommand].map((a) => a.then)).toEqual([
			'walks',
			'walks',
			'digs',
			'walks',
			'flies'
		]);
		for (const other of [scout, soldier, shockTrooper, royalCommand]) {
			expect(enforcer.ms).toBeGreaterThan(other.ms + 4000);
			expect(enforcer.light).toBeGreaterThan(other.light);
		}
		const aware = Object.entries(ARRIVALS).filter(([, a]) => a.aware);
		expect(aware.map(([kind]) => kind)).toEqual(['royalCommand']);
	});

	it('shakes the ground for the Enforcer alone: by the rule of #3421, on sand too', () => {
		const at = { x: 0, y: 0, z: SKYFALL.out };
		const speed = (heightAt(100) - heightAt(0)) / 0.1;
		expect(speed).toBeGreaterThan(3);
		const felt = (who: 'scout' | 'soldier' | 'enforcer') =>
			tremorShake({ ...at, z: at.z - 150 }, { kind: 'land', who, at, speed });
		expect([felt('scout'), felt('soldier')]).toEqual([0, 0]);
		expect(felt('enforcer')).toBeGreaterThan(0);
	});
});
