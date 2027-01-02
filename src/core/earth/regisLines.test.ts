// The Regis's 71 lines (#3917): each has a moment that can play it, and none plays where it does not fit.
import { describe, expect, it } from 'vitest';
import { length, sub, type Vec3 } from '../math';
import * as onFoot from '../onfoot';
import { hands } from '../players/hands.checks';
import { bodyAt } from '../playerMode';
import { applyHit, type Run } from '../run';
import { enforcerAt } from './enforcer';
import { FLOWERS, shelterOf } from './flowers';
import type { Told } from './invidOrders';
import {
	inFlowers,
	QUIET,
	REGIS,
	spoken,
	type Regis,
	type RegisHears,
	type RegisQuarry
} from './regis';
import {
	handRules,
	play,
	type Played,
	regisRules,
	stageOf,
	start,
	talks,
	world
} from './regis.checks';
import { cueOf, CUES, MOMENTS, REGIS_WORDS, type RegisMoment } from './regisLines';
import { royalAt, type RoyalMind } from './royal';
import { scoutAt, type Scout } from './scout';
import { at } from './scout.checks';
import { trooperAt } from './trooper';

const scout = (id: number, x: number, z = 0) => scoutAt(world, { x, z }, 0, id);
const { flowers = [], buildings } = world.layout;
const plant: Vec3 = { x: flowers[0]!.x, y: 0, z: flowers[0]!.z };
const { lot } = buildings[0]!;
const house = at((lot.x0 + lot.x1) / 2, lot.z0 - 4);
/** Out on the sand, no house near. */
const SAND = at(900, 0);

const sees = (s: Scout, where: Vec3): Scout => ({
	...s,
	alert: { ...s.alert, state: 'spotted', at: where, sees: true }
});
const hunts = (s: Scout, where: Vec3): Scout => ({
	...s,
	alert: { ...s.alert, state: 'heard', at: where }
});
const feels = (s: Scout, where: Vec3): Scout => ({
	...s,
	mind: { ...s.mind, felt: { at: where, ms: 0, quietMs: 0 } }
});
const claws = (s: Scout): Scout => ({ ...s, claw: { phase: 'raise', ms: 0 } });
const sent = (s: Scout, leave: readonly Vec3[] = []): Scout => {
	const told: Told = { by: 9, rank: 1, phase: 'go', ms: 0, at: s.position, leave };
	return { ...s, told };
};
const royal = (hue: 'pink' | 'green', more: Partial<RoyalMind>, near: Vec3): Scout => {
	const s = royalAt(world, { x: near.x - 20, z: near.z + 6 }, 0, 8, 10, hue);
	return { ...s, royal: { ...s.royal!, ...more } };
};
const quarry = (where: Vec3, more: Partial<RegisQuarry> = {}): RegisQuarry => ({
	at: where,
	hurt: [0, 0],
	fallen: false,
	alone: true,
	machine: () => null,
	...more
});

/** Two Scouts by `where`, and what `more` makes of them. */
type Scene = Partial<RegisHears> & { readonly wave?: RegisHears['wave'] };
const pair = (where: Vec3) => [
	scout(1, where.x - 12, where.z),
	scout(2, where.x - 16, where.z + 5)
];
function scene(where: Vec3, more: (two: readonly Scout[]) => Scene): RegisHears {
	const two = pair(where);
	return {
		was: two,
		now: two,
		down: [],
		ears: [where],
		wave: { index: 2, fighting: true, seed: 3 },
		quarry: quarry(where),
		layout: world.layout,
		...more(two)
	};
}

const turned = (where: Vec3, one: (s: Scout) => Scout, more: Scene = {}) =>
	scene(where, ([a, b]) => ({ now: [one(a!), b!], ...more }));
const joined = (where: Vec3, was: Scout, now: Scout) =>
	scene(where, (two) => ({ was: [...two, was], now: [...two, now] }));
const still = (where: Vec3, one: (s: Scout) => Scout, more: Scene = {}) =>
	scene(where, ([a, b]) => ({ was: [one(a!), b!], now: [one(a!), b!], ...more }));

const enforcer = (where: Vec3) => {
	const s = enforcerAt(world, { x: where.x - 30, z: where.z }, 0, 7);
	return joined(where, s, { ...s, enforcer: { ...s.enforcer!, phase: 'lights', aim: where } });
};
/** One under the ground told of as it goes `from` one thing `to` another. */
const trooper = (from: 'under' | 'dig', to: 'swell' | 'climb', ordered = false) => {
	const s = trooperAt(world, { x: SAND.x - 20, z: 0 }, 0, 7, true);
	const told = ordered ? { ordered: true as const } : {};
	const as = (phase: typeof from | typeof to) => ({
		...s,
		trooper: { ...s.trooper!, phase, ...told }
	});
	return joined(SAND, as(from), as(to));
};
const act = { kind: 'gun', ms: 0 } as unknown as RoyalMind['act'];
const cell = { at: at(SAND.x + 5, 0), reach: 260, runs: true, loose: true } as const;
const shelter = shelterOf(flowers, undefined, 0);
const eight = Array.from({ length: 3 }, (_, k) => scout(20 + k, SAND.x - 14, 8 * k));

/** What happens for each moment, every way that opens a line of its own. */
const SCENES: Readonly<Record<RegisMoment, readonly RegisHears[]>> = {
	idle: [scene(SAND, () => ({}))],
	control: [scene(SAND, () => ({})), still(SAND, (s) => sees(s, SAND))],
	tends: [still(SAND, (s) => ({ ...s, mind: { ...s.mind, tends: true } }))],
	search: [
		still(SAND, (s) => hunts(s, SAND)),
		still(SAND, (s) => feels(hunts(s, SAND), SAND)),
		still(house, (s) => hunts(s, house))
	],
	player: [still(SAND, (s) => sees(s, SAND))],
	wave: [scene(SAND, () => ({}))],
	attack: [
		still(SAND, (s) => sees(s, SAND)),
		still(SAND, (s) => sees(s, SAND), { quarry: quarry(SAND, { machine: () => 'near' }) })
	].map((h) => ({ ...h, now: [claws(h.now[0]!), h.now[1]!] })),
	down: [scene(SAND, () => ({ down: [{ at: SAND, kind: 'shockTrooper' }] }))],
	lost: [scene(SAND, ([a, b]) => ({ was: [sees(a!, SAND), b!] }))],
	spotted: [turned(SAND, (s) => sees(s, SAND))],
	scout: [turned(SAND, (s) => sent(s))],
	flowers: [turned(plant, (s) => sees(s, plant), { shelter })],
	pink: [royal('pink', {}, SAND)].map((s) => joined(SAND, s, sees(s, SAND))),
	green: [royal('green', {}, SAND)].map((s) => joined(SAND, s, royal('green', { act }, SAND))),
	trooper: [trooper('under', 'swell')],
	enforcer: [enforcer(SAND), enforcer(house)],
	decoy: [turned(SAND, (s) => feels(s, cell.at), { pulses: [cell] })],
	decoyed: [
		turned(SAND, (s) => sent(s, [cell.at])),
		joined(SAND, royal('pink', {}, SAND), royal('pink', { wise: true }, SAND))
	],
	torn: [scene(SAND, () => ({ torn: plant }))],
	losing: [
		scene(SAND, ([a, b]) => ({
			was: [a!, b!, eight[0]!],
			now: [a!, b!, { ...eight[0]!, health: { max: 1, left: 0 }, fell: true }]
		}))
	],
	bigDown: [scene(SAND, () => ({ down: [{ at: SAND, kind: 'enforcer' }] }))],
	hurt: [scene(SAND, () => ({ quarry: quarry(SAND, { hurt: [0.34, 0.67] }) }))],
	fallen: [scene(SAND, () => ({ quarry: quarry(SAND, { fallen: true, hurt: [0.67, 1] }) }))]
};

/** Every line she says over `rounds` of `h`, her quiet over each time. */
function heard(h: RegisHears, rounds: number, more: Partial<Regis> = {}): Map<string, RegisMoment> {
	const out = new Map<string, RegisMoment>();
	let her: Regis = { ...QUIET, wave: h.wave.index, ...more };
	for (let k = 0; k < rounds; k++) {
		her = { ...her, speaks: null, waits: [], quietMs: 0, restMs: 0, museMs: 0, ...more };
		const { regis, said } = spoken(her, h);
		for (const s of said) out.set(cueOf(s.moment).lines[s.line]!.clip, s.moment);
		her = regis;
	}
	return out;
}
const clips = (m: RegisMoment) => cueOf(m).lines.map((l) => l.clip);

describe('the Regis’s lines (#3917)', () => {
	it('are David’s 71, each for one moment', () => {
		expect(new Set(REGIS_WORDS.map((w) => w.clip)).size).toBe(71);
		expect(REGIS_WORDS).toHaveLength(71);
		for (const gone of ['regis_idle_1', 'regis_idle_7', 'regis_trooper_2'])
			expect(REGIS_WORDS.map((w) => w.clip)).not.toContain(gone);
	});

	it.each(MOMENTS)('%s: every line of it can be said, and at that moment', (moment) => {
		const got = new Map<string, RegisMoment>();
		for (const h of SCENES[moment])
			for (const [clip, m] of heard(h, 250, moment === 'wave' ? { wave: -1 } : {}))
				if (m === moment) got.set(clip, m);
		expect([...got.keys()].sort()).toEqual(clips(moment).sort());
	});

	const only = (h: RegisHears, moment: RegisMoment, more?: Partial<Regis>) =>
		[...heard(h, 250, more)].flatMap(([clip, m]) => (m === moment ? [clip] : [])).sort();

	it('say no more than is so', () => {
		// Nobody has been found.
		expect(only(SCENES.control[0]!, 'control')).not.toContain('regis_control_4');
		const looks = SCENES.search[0]!;
		expect(only(looks, 'search')).toEqual([
			'regis_search_1',
			'regis_search_4',
			'regis_search_5',
			'regis_search_6'
		]);
		// With nobody else to tell.
		const alone = still(SAND, (s) => hunts(s, SAND));
		expect(only({ ...alone, was: [alone.was[0]!], now: [alone.now[0]!] }, 'search')).not.toContain(
			'regis_search_6'
		);
		const [bare, near] = SCENES.attack;
		const machines = ['regis_attack_4', 'regis_attack_7'];
		expect(only(bare!, 'attack').filter((c) => machines.includes(c))).toEqual([]);
		const on = { ...near!, quarry: quarry(SAND, { machine: () => 'on' }) };
		expect(only(on, 'attack').filter((c) => machines.includes(c))).toEqual(['regis_attack_4']);
		// The first wave.
		const first = { ...SCENES.wave[0]!, wave: { index: 0, fighting: true, seed: 3 } };
		expect(only(first, 'wave', { wave: -1 })).toEqual([
			'regis_wave_1',
			'regis_wave_2',
			'regis_wave_4'
		]);
		// Others in the world.
		const shared = { ...SCENES.player[0]!, quarry: quarry(SAND, { alone: false }) };
		expect(only(shared, 'player')).toEqual(clips('player').slice(1));
		// A bare plant spares nobody.
		expect(only({ ...SCENES.flowers[0]!, shelter: undefined }, 'flowers')).toEqual([
			'regis_flower_2',
			'regis_flower_3'
		]);
		expect(only(enforcer(SAND), 'enforcer')).toEqual(['regis_enforcer_1']);
	});

	it('are said to a Battloid, an Enforcer or a rising Trooper through another', () => {
		for (const m of ['pink', 'green', 'enforcer', 'trooper'] as const)
			for (const h of SCENES[m]) {
				const { regis } = spoken({ ...QUIET, wave: 2, quietMs: 1, restMs: 0 }, h);
				expect(regis.speaks, m).toMatchObject({ moment: m });
				expect([1, 2]).toContain(regis.speaks!.who);
				expect([7, 8]).toContain(regis.speaks!.whom);
			}
	});

	it('come of nothing that is not so', () => {
		// A Trooper that thinks better of digging in; a pink one already roused.
		const rise = (h: RegisHears) => [...heard(h, 30).values()].includes('trooper');
		expect(rise(trooper('dig', 'climb'))).toBe(false);
		// Nor of one she has told to rise doing so (#4338).
		expect(rise(trooper('under', 'swell'))).toBe(true);
		expect(rise(trooper('under', 'swell', true))).toBe(false);
		const roused = royal('pink', { roused: { ms: 0, quietMs: 0 } }, SAND);
		expect([...heard(joined(SAND, roused, sees(roused, SAND)), 30).values()]).not.toContain('pink');
		// With nobody noticed she speaks to no player, and with somebody in sight she is not idle.
		expect([...heard(SCENES.idle[0]!, 300).values()]).not.toContain('player');
		expect([...heard(SCENES.player[0]!, 300).values()]).not.toContain('idle');
		// To a player, rarely.
		let to = 0;
		for (let k = 0; k < 400; k++) {
			const her = { ...QUIET, drawn: k, wave: 2, quietMs: 0, restMs: 0, museMs: 0 };
			if (spoken(her, SCENES.search[0]!).regis.speaks?.moment === 'player') to++;
		}
		expect(to).toBeGreaterThan(10);
		expect(to).toBeLessThan(80);
	});

	it('are none twice in the table, and all last as long as they are said to', () => {
		for (const { lines } of Object.values(CUES))
			for (const { ms } of lines) expect(ms).toBeGreaterThan(900);
		expect(REGIS.restMs).toBeLessThan(REGIS.quietMs[0]);
	});
});

describe('the Regis’s lines in a run (#3917)', () => {
	const rules = handRules();
	/** `run` on till she says something of `moment`. */
	const until = (run: Run, moment: RegisMoment, ticks: number) => {
		const { said } = play(rules, run, ticks);
		return said.find((s) => s.kind === 'starts' && s.moment === moment);
	};
	const begun = (who: Parameters<typeof stageOf>[0], off: number, more: readonly Scout[] = []) => {
		const run = talks(start(rules, [stageOf(who, off)]));
		return { ...run, scouts: [...run.scouts!, ...more] };
	};

	it('tell of an Enforcer’s beam, through a Scout', () => {
		const run = begun('enforcer', 35, [scout(40, -30, 9)]);
		expect(until(run, 'enforcer', 900)).toMatchObject({ who: 40, what: 'scout' });
	});

	it('tell of a player going down, though the world stops with them', () => {
		const run = start(handRules(false), [stageOf('scout', 5)]);
		const near = { ...run, regis: { ...run.regis!, speaks: null } };
		const { run: end, said } = play(handRules(false), near, 1500);
		expect(end.death.mia).toBeTruthy();
		expect(said.at(-1)).toMatchObject({ kind: 'starts', moment: 'fallen' });
	});

	it('tell of one of hers shot down, by what it was', () => {
		const run = begun('enforcer', 35, [scout(40, -30, 9)]);
		const hit = { victim: { kind: 'scout', id: run.scouts![0]!.id }, damage: 999 } as const;
		expect(until(applyHit(run, hit, rules).run, 'bigDown', 60)).toMatchObject({ who: 40 });
	});

	it('tell of a plant torn', () => {
		const kit = rules.flowers!;
		const run = begun('scout', 20);
		const step = kit.code.tear({ run, contact: null, hit: null }, 0, rules);
		const { regis, said } = spoken(run.regis, {
			was: run.scouts!,
			now: run.scouts!,
			down: [],
			ears: [at(0, 0)],
			wave: { index: -1, fighting: false, seed: 0 },
			torn: step.flowers?.torn
		});
		expect(said).toMatchObject([{ moment: 'torn' }]);
		expect(regis.speaks!.at).toEqual(step.flowers!.torn);
	});

	it('require over two continuous stationary seconds in a Flower of Life before playing regis_flower_2 (#4528)', () => {
		const noShelter = regisRules('&flowershelter=off');
		const setup = (): Run => {
			const staged = start(noShelter, [{ kind: 'pilot', at: plant, yaw: 0 }]);
			const watcher = sees(scout(40, plant.x - 28, plant.z), plant);
			return {
				...staged,
				scouts: [watcher],
				regis: { ...QUIET, quietMs: 0, restMs: 0, museMs: 60_000, lastClip: 'regis_flower_3' }
			};
		};
		const clipOf = (s: { readonly moment: RegisMoment; readonly line: number }) =>
			cueOf(s.moment).lines[s.line]!.clip;

		// Exactly 120 stationary ticks (2.0 s): regis_flower_2 cannot trigger.
		const atTwo = play(noShelter, setup(), 120, ({ run }) => ({
			...run,
			regis: { ...run.regis!, quietMs: 0, restMs: 0, museMs: 60_000 }
		}));
		expect(atTwo.said.filter((s) => s.kind === 'starts').map(clipOf)).not.toContain(
			'regis_flower_2'
		);

		// Continuing stationary past 2.0 s triggers regis_flower_2.
		const pastTwo = play(noShelter, atTwo.run, 5);
		expect(pastTwo.said.filter((s) => s.kind === 'starts').map(clipOf)).toContain('regis_flower_2');

		// Two 1.5 s stops separated by a brief walk inside the flower reset the timer and never trigger it.
		const walk = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });
		const firstStop = play(noShelter, setup(), 90, ({ run }) => ({
			...run,
			regis: { ...run.regis!, quietMs: 0, restMs: 0, museMs: 60_000 }
		}));
		const moved = play(
			noShelter,
			firstStop.run,
			10,
			({ run }) => ({ ...run, regis: { ...run.regis!, quietMs: 0, restMs: 0, museMs: 60_000 } }),
			walk
		);
		const secondStop = play(noShelter, moved.run, 90, ({ run }) => ({
			...run,
			regis: { ...run.regis!, quietMs: 0, restMs: 0, museMs: 60_000 }
		}));
		const allClips = [...firstStop.said, ...moved.said, ...secondStop.said]
			.filter((s) => s.kind === 'starts')
			.map(clipOf);
		expect(allClips).not.toContain('regis_flower_2');
	});

	describe('count a stop in a Flower of Life from the first tick standing still (#4528)', () => {
		const noShelter = regisRules('&flowershelter=off');
		const clipOf = (s: { readonly moment: RegisMoment; readonly line: number }) =>
			cueOf(s.moment).lines[s.line]!.clip;
		/** Nothing but `regis_flower_2` left for her to say, and she free to say it. */
		const ready = (run: Run): Run => ({
			...run,
			regis: { ...run.regis!, speaks: null, quietMs: 0, restMs: 0, museMs: 60_000 }
		});
		/** The pilot, facing +x, `back` m short of the flower's heart, and seen. */
		const setup = (back: number): Run => {
			const from = { ...plant, x: plant.x - back };
			const staged = start(noShelter, [{ kind: 'pilot', at: from, yaw: Math.PI / 2 }]);
			return {
				...staged,
				scouts: [sees(scout(40, plant.x - 28, plant.z), from)],
				regis: { ...QUIET, museMs: 60_000, lastClip: 'regis_flower_3' }
			};
		};
		const inside = (run: Run) => inFlowers(bodyAt(run), world.layout);
		const spoke = (said: Played['said']) => said.filter((s) => s.kind === 'starts').map(clipOf);
		/** On for `ticks`, hands off, the body never moving. */
		const stands = (run: Run, ticks: number) => {
			const held = bodyAt(run);
			return play(noShelter, run, ticks, (step) => {
				expect(bodyAt(step.run)).toEqual(held);
				return ready(step.run);
			});
		};
		/** Silent through exactly 120 still ticks, and heard on the next. */
		const exactly = (stopped: Run) => {
			expect(inside(stopped)).toBe(true);
			const two = stands(ready(stopped), 120);
			expect(spoke(two.said)).not.toContain('regis_flower_2');
			expect(spoke(stands(two.run, 1).said)).toContain('regis_flower_2');
		};

		/** Walked at `forward` of the stick, then let go: where the last tick that moved left them, and how far it did. */
		const slowed = (forward: number, back = 0.5) => {
			const push = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward }) });
			let { run } = play(noShelter, setup(back), 10, (step) => ready(step.run), push);
			for (let last = Infinity, before = run; ;) {
				const on = play(noShelter, run, 1, (step) => ready(step.run)).run;
				const went = length(sub(bodyAt(on), bodyAt(run)));
				if (went === 0) return { run, last, before };
				[before, run, last] = [run, on, went];
			}
		};

		it('walking in, the last tick that moved the one that got there', () => {
			// As far as the same walk goes out on the sand, so that it ends just over the edge.
			const { run, last } = slowed(1, 6);
			const walked = bodyAt(run).x - (plant.x - 6);
			const into = slowed(1, FLOWERS.shelterRadius + walked - last / 2);
			expect(inside(into.before)).toBe(false);
			exactly(into.run);
		});

		it('slowing to a stop inside one', () => {
			exactly(slowed(1).run);
		});

		it('slowing to a stop whose last move is under a millimetre', () => {
			const sticks = Array.from({ length: 60 }, (_, k) => 0.4 + k / 100);
			const faint = sticks
				.map((forward) => slowed(forward))
				.find(({ last }) => last > 1e-5 && last < 1e-3);
			expect(faint).toBeDefined();
			exactly(faint!.run);
		});
	});
});
