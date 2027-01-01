// The Regis (#3916) in a run's rules, on the wire, and in a shared world: what core/net
// wires up. Whom she takes and what it does is core/earth/regis's tests.
import { describe, expect, it } from 'vitest';
import { RINGS } from '../earth/land';
import { play, regisRules, stageOf, start, STILL, talks, world } from '../earth/regis.checks';
import { pickRegis, REGIS_CODE } from '../earth/regis';
import { pickShotRegis } from '../earth/regisPose';
import { scoutAt } from '../earth/scout';
import { TROOPER, trooperAt } from '../earth/trooper';
import { EXPERIMENTS } from '../experiments';
import { heardBy } from '../players/events';
import { createWorld, joinWorld, seatOf, stepWorld } from '../players/world';
import { applyHit, stepRun, type Run } from '../run';
import { coopRules } from './mp/hostedWorld';
import { isRunStart } from './start';

const ON = regisRules();
const soldiers = { kind: 'swarm', scene: 'soldier', count: 5 };
const plain = (x: unknown) => JSON.parse(JSON.stringify(x)) as unknown;

describe('the Regis in a run (#3916)', () => {
	it('is only with her Experimental toggle on: off, a run is as it always was', () => {
		expect(['?regis=on', '', '?regis=off'].map(pickRegis)).toEqual([true, false, false]);
		expect(EXPERIMENTS.find((e) => e.param === 'regis')?.issue).toBe(3916);
		expect(ON.scouts!.regis).toBe(REGIS_CODE);
		const off = regisRules('');
		expect(off.scouts).not.toHaveProperty('regis');
		const got = play(off, start(off, [soldiers]), 300);
		expect(got.said).toEqual([]);
		expect(got.run).not.toHaveProperty('regis');
	});

	it('changes nothing for the Invid till she speaks', () => {
		const off = regisRules('');
		let [a, b] = [talks(start(ON, [soldiers])), start(off, [soldiers])];
		let spoke = false;
		for (let t = 0; t < 600 && !spoke; t++) {
			[a, b] = [stepRun(a, STILL, ON).run, stepRun(b, STILL, off).run];
			spoke = !!a.regis?.speaks;
			expect(a.scouts, `tick ${t}`).toEqual(b.scouts);
		}
		expect(spoke).toBe(true);
	});

	it('`?shotregis=<kind>:<m>` stages one she is in, on the wire as in the link', () => {
		const stage = pickShotRegis('?shotregis=trooper:20');
		expect(stage).toEqual(stageOf('trooper', 20));
		for (const word of ['', 'royal:20', 'scout', 'scout:x', 'scout:400', 'scout:20:1'])
			expect(pickShotRegis(`?shotregis=${word}`), word).toBeNull();
		const from = (s: unknown) => ({ from: 'deck', speed: 0, stages: [s] });
		expect(isRunStart(from(stage))).toBe(true);
		expect(isRunStart(from({ kind: 'regis', who: 'royal', off: 20 }))).toBe(false);
		expect(start(ON, [stage]).regis!.speaks).toMatchObject({ who: 1, moment: 'spotted' });
	});
});

describe('the Regis in a shared world (#3916)', () => {
	const shared = coopRules(ON);
	const begin = (): Run => talks(start(shared, [soldiers]));

	it('is in the one Invid for everybody, stepped once a tick, and everybody hears the line', () => {
		let world = joinWorld(createWorld(begin(), 'ada'), 'ben', begin());
		let alone = begin();
		let starts = 0;
		let speaking = 0;
		for (let t = 0; t < 900; t++) {
			const out = stepWorld(world, { ada: STILL, ben: STILL }, shared);
			// As it comes off the wire.
			world = plain(out.world) as typeof world;
			alone = stepRun(alone, STILL, shared).run;
			const [ada, ben] = [seatOf(world, 'ada'), seatOf(world, 'ben')];
			expect(ada.regis, `tick ${t}`).toEqual(ben.regis);
			// Her first line takes nobody's picture here (#4164), nor makes anybody safe.
			expect(ada.regis, `tick ${t}`).not.toHaveProperty('shot');
			expect(ada.pilotHurt?.safeUntil ?? 0, `tick ${t}`).toBe(0);
			expect(ada.regis!.speaks, `tick ${t}`).toEqual(plain(alone.regis!.speaks));
			if (ada.regis!.speaks) speaking++;
			const told = out.events.filter((e) => e.kind === 'regis');
			starts += told.length;
			for (const id of ['ada', 'ben'])
				expect(!!heardBy(id, { events: out.events, run: seatOf(world, id) }).regis).toBe(
					!!told.length
				);
			for (const e of told) expect(e.who).toBeNull();
		}
		// It began and it ended, once each: not once a player.
		expect(starts).toBe(2);
		expect(speaking).toBeGreaterThan(100);
	});

	it('takes one near any of them, whoever’s step moves the world', () => {
		const at = (x: number) => ({ kind: 'pilot', at: { x, y: 0, z: 0 }, yaw: 0 });
		const [near, far] = [begin(), talks(start(shared, [soldiers, at(150)]))];
		const speaks = (first: Run, second: Run) => {
			let world = joinWorld(createWorld(first, 'ada'), 'ben', second);
			// One of hers goes down by the one of them that is near.
			const hit = { victim: { kind: 'scout', id: 1 }, damage: 99 } as const;
			const { scouts } = applyHit(near, hit, shared).run;
			world = { ...world, scouts: scouts! };
			for (let t = 0; t < 120; t++) {
				world = stepWorld(world, { ada: STILL, ben: STILL }, shared).world;
				if (world.regis?.speaks) return world.regis.speaks.who;
			}
			return null;
		};
		const chief = near.scouts!.find((s) => s.kind === 'soldier')!.id;
		expect(speaks(near, far)).toBe(chief);
		expect(speaks(far, near)).toBe(chief);
	});

	it('brings its buried Shock Troopers up on “Rise from below!”, the same for everybody (#4338)', () => {
		const z = RINGS.sand[1] + 50;
		const pilot = { kind: 'pilot', at: { x: 0, y: 0, z }, yaw: 0 };
		const first = trooperAt(world, { x: -30, z }, 0, 1);
		const due = { ms: TROOPER.burrow.underRoamMs, run: TROOPER.ridge + 1 };
		const scouts = [
			{ ...first, trooper: { ...first.trooper!, ...due } },
			trooperAt(world, { x: 30, z: z + 10 }, 0, 2),
			trooperAt(world, { x: 0, z: z + 40 }, 0, 3),
			scoutAt(world, { x: 20, z: z - 20 }, 0, 9)
		];
		const staged = (): Run => ({ ...talks(start(shared, [pilot])), scouts });
		let both = joinWorld(createWorld(staged(), 'ada'), 'ben', staged());
		let told = 0;
		for (let t = 0; t < 240; t++) {
			const out = stepWorld(both, { ada: STILL, ben: STILL }, shared);
			both = plain(out.world) as typeof both;
			told += out.events.filter((e) => e.kind === 'regis').length;
			const [ada, ben] = [seatOf(both, 'ada'), seatOf(both, 'ben')];
			expect(ada.scouts, `tick ${t}`).toEqual(ben.scouts);
		}
		expect(told).toBeGreaterThan(0);
		const phases = both.scouts!.flatMap((s) => s.trooper?.phase ?? []);
		expect(phases).toEqual(['up', 'up', 'up']);
	});
});
