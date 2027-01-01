// Protoculture brought home to the Alpha Fighter's hangar (#4368), and what it buys, in a
// run as the game does it: through `stepRun`, `stepWorld` and a server's rules.
import { describe, expect, it } from 'vitest';
import {
	besideJet,
	end,
	fly,
	flying,
	homeward,
	inAir,
	jetOf,
	rolledOut,
	rulesOf
} from '../earth/alphaFlight.checks';
import { ALPHA_HANGAR, HANGAR_BENCH, type AlphaHangar } from '../earth/alphaHangar';
import {
	ALPHA_PILE,
	NO_ALPHA_LEVELS,
	partPrice,
	pileCans,
	type AlphaLevels,
	type AlphaPart
} from '../earth/alphaPile';
import { CELLS } from '../earth/cells';
import { spotFrom } from '../earth/garage';
import { HIVE } from '../earth/hive';
import { scoutAt, scoutBody } from '../earth/scout';
import { SCRAP } from '../earth/scrap';
import { HOLDS } from '../hold/hold';
import { STAND_STILL } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { createWorld, joinWorld, SOLO, stepWorld } from '../players/world';
import { applyHit, driveOffer, useOffer, type Run, type RunInput } from '../run';
import { jsonUnsafe, throughJson } from './json.checks';
import { viewOf } from './view';

const rules = rulesOf(5);
const at = rules.alphaHangar!.at;
const READY: AlphaHangar = { uncoveredAt: -60_000, stageAt: -60_000, stage: 3, paid: 0 };
const can = CELLS.cell;
/** `cans` on the pilot's belt. */
const carrying = (run: Run, cans: number): Run => ({
	...run,
	cells: { ...run.cells!, belt: cans * can, whole: cans * can, nextMs: 1e9 }
});
const withScrap = (run: Run, have: number): Run => ({ ...run, scrap: { ...run.scrap!, have } });
const pile = (run: Run) => pileCans(run.alphaHangar);
/** On their feet in the hangar's own frame, looking `yaw` of it. */
function stood(run: Run, right: number, out: number, yaw: number): Run {
	const { x, z } = spotFrom(at, right, out);
	return placePilot(run, rules, { x, y: 0, z }, at.yaw + yaw);
}
/** Out before the doorway, looking in. */
const outside = (hangar: AlphaHangar = { stage: 0, paid: 0 }) =>
	stood(besideJet(rules, hangar), 0, ALPHA_HANGAR.deep / 2 + 3, Math.PI);
const WALK = () => ({ foot: () => ({ ...STAND_STILL, forward: 1 }) });
/** The Use pressed and kept down. */
const HOLD = (_: Run, t: number) => ({ exit: () => t === 0, exitHeld: () => t > 20 });
const LONG = HOLDS.mend + 500;
/** At the bench, facing it, with `cans` on it. */
const atBench = (cans: number) =>
	stood(
		besideJet(rules, { ...READY, pile: cans * can }),
		-6.35,
		HANGAR_BENCH.out[1] + 0.7,
		Math.PI
	);
/** At `part` of the jet, facing it, with `cans` on the pile, `scrap` on them and the jet at `levels`. */
function atPart(part: AlphaPart, cans: number, scrap = 0, levels?: Partial<AlphaLevels>): Run {
	const run = withScrap(
		besideJet(rules, {
			...READY,
			pile: cans * can,
			...(levels ? { levels: { ...NO_ALPHA_LEVELS, ...levels } } : {})
		}),
		scrap
	);
	const { alpha } = ALPHA_HANGAR;
	if (part === 'guns') return stood(run, 0, alpha + 5.13 + 0.9, Math.PI);
	return stood(run, 3.2, alpha + (part === 'shields' ? 1.8 : 0.2), -Math.PI / 2);
}
const told = (run: Run, ms: number, plan: Parameters<typeof fly>[3]) => {
	const steps = fly(run, rules, ms, plan);
	return { run: end(run, steps), said: steps.flatMap((s) => s.alphaHangar ?? []) };
};

describe('the pile in the Alpha Fighter’s hangar (#4368)', () => {
	it('takes what the pilot carries as they walk in, cloth on or off, and once', () => {
		const out = end(outside(), fly(carrying(outside(), 2), rules, 200));
		expect([pile(out), out.cells!.belt]).toEqual([0, 2 * can]);
		const { run, said } = told(out, 3000, WALK);
		expect([pile(run), run.cells!.belt, run.cells!.whole]).toEqual([2, 0, 0]);
		expect(said).toMatchObject([{ stored: 2 * can }]);
	});

	it('is as good as the pilot’s belt for what they came in with in parts', () => {
		const from = carrying(outside(), 1);
		const run = end(
			from,
			fly({ ...from, cells: { ...from.cells!, belt: can + 1 } }, rules, 3000, WALK)
		);
		expect(run.alphaHangar!.pile).toBeCloseTo(can + 1);
		expect(pile(run)).toBe(1);
	});

	it('takes what was picked up on the way as the jet lands', () => {
		const air = flying(rules);
		const from = carrying(inAir(air, { x: at.x, y: 80, z: at.z }, 0, 60), 2);
		const steps = fly(from, rules, 90_000, homeward(rules), (r) => !!jetOf(r)?.home);
		const home = end(from, steps);
		expect(jetOf(home)?.home).toBe(true);
		expect([pile(home), home.cells!.belt]).toEqual([2, 0]);
	}, 30_000);

	it('has a canister the jet comes near on the belt, unless its tank is low', () => {
		const out = rolledOut(rules);
		const { x, z } = out.craft.position;
		const near = (fuel: number): Run => ({
			...out,
			alphaHangar: { ...out.alphaHangar!, jet: { ...jetOf(out)!, fuel } },
			hand: {
				...out.hand!,
				dropped: [{ id: 99, item: { kind: 'cell' }, at: { x: x + 5, y: 0, z }, yaw: 0, downAt: 0 }]
			}
		});
		const full = end(out, fly(near(180), rules, 1500));
		expect([full.cells!.belt, full.hand!.dropped.some((d) => d.id === 99)]).toEqual([can, false]);
		const low = end(out, fly(near(20), rules, 1500));
		expect([low.cells!.belt, Math.round(jetOf(low)!.fuel)]).toEqual([0, 50]);
	});

	it('gives a canister back at a hold, for the Cyclone, and does not take it again in there', () => {
		const from = atBench(4);
		expect(useOffer(from, rules)).toBe('takeCan');
		const one = end(from, fly(from, rules, HOLDS.take + 30, HOLD));
		expect([pile(one), one.cells!.belt, one.cells!.whole]).toEqual([3, can, can]);
		// Kept down, it goes on till the belt is full, and then nothing else.
		const full = end(from, fly(from, rules, 4000, HOLD));
		expect([pile(full), full.cells!.belt]).toEqual([1, 3 * can]);
		const later = end(full, fly(full, rules, 1000));
		expect([pile(later), later.cells!.belt]).toEqual([1, 3 * can]);
		// With no room for another, the Use is for what is on them (#2900).
		expect(useOffer(later, rules)).toBe('throw');
	});

	it('says what is there, and gives nothing, with nothing on it', () => {
		const from = atBench(0);
		expect(useOffer(from, rules)).toBe('pileIs');
		const after = end(from, fly(from, rules, 2000, HOLD));
		expect([pile(after), after.cells!.belt]).toEqual([0, 0]);
		// Across the hangar it says nothing.
		expect(useOffer(stood(from, 6.5, 12, 0), rules)).toBeNull();
	});

	it('is one for everybody: two bring, either spends, and it is plain data', () => {
		let world = joinWorld(
			createWorld(carrying(outside(READY), 3), 'ada'),
			'ben',
			carrying(stood(outside(READY), 2, ALPHA_HANGAR.deep / 2 + 3, Math.PI), 2)
		);
		const go = (ms: number, input: () => RunInput) => {
			for (let t = 0; t < ms / (1000 / 60); t++)
				world = stepWorld(world, { ada: input(), ben: input() }, rules).world;
		};
		go(100, () => hands());
		go(3000, () => hands(WALK()));
		expect(pileCans(world.alphaHangar)).toBe(5);
		expect([world.players['ada']!.cells!.belt, world.players['ben']!.cells!.belt]).toEqual([0, 0]);
		const buyer = atPart('guns', 5);
		const bought = end(buyer, fly(buyer, rules, LONG, HOLD));
		expect(jsonUnsafe(bought.alphaHangar)).toEqual([]);
		const view = throughJson(viewOf(createWorld(bought), SOLO, rules));
		expect(view.alphaHangar).toEqual(bought.alphaHangar);
		expect(bought.alphaHangar).toMatchObject({ levels: { guns: 1 }, pile: 0 });
	});
});

describe('the Alpha Fighter made better (#4368)', () => {
	it.each(['guns', 'missiles', 'shields'] as const)(
		'has its %s bought where the pilot stands at them, a hold for each level',
		(part) => {
			const from = atPart(part, 15, 50);
			expect(rules.alphaHangar!.code.partNow(from, rules)).toEqual({
				part,
				cans: 5,
				scrap: 0,
				short: false
			});
			expect(useOffer(from, rules)).toBe('upgrade');
			const one = told(from, LONG, HOLD);
			expect(one.said).toMatchObject([{ fitted: { part, level: 1 } }]);
			expect([pile(one.run), one.run.scrap!.have]).toEqual([10, 50]);
			const let_ = end(one.run, fly(one.run, rules, 100));
			const two = told(let_, LONG, HOLD);
			expect(two.said).toMatchObject([{ fitted: { part, level: 2 } }]);
			expect([pile(two.run), two.run.scrap!.have]).toEqual([0, 0]);
			expect(two.run.alphaHangar!.levels).toEqual({ ...NO_ALPHA_LEVELS, [part]: 2 });
			// There is no more to do to it but get in.
			const done = end(two.run, fly(two.run, rules, 100));
			expect(rules.alphaHangar!.code.partNow(done, rules)).toBeNull();
			expect(useOffer(done, rules)).toBe('in');
		}
	);

	it('costs all of its price or nothing, and a tap still gets in', () => {
		for (const [cans, scrap, levels] of [
			[4, 99, {}],
			[10, 49, { guns: 1 }],
			[9, 50, { guns: 1 }]
		] as const) {
			const poor = atPart('guns', cans, scrap, levels);
			expect(rules.alphaHangar!.code.partNow(poor, rules)).toMatchObject({ short: true });
			expect(useOffer(poor, rules)).toBe('in');
		}
		const rich = atPart('guns', 5);
		const tap = (_: Run, t: number) => ({ exit: () => t === 0, exitTap: () => t === 4 });
		const steps = fly(rich, rules, 300, tap);
		expect(steps[2]!.run.alphaFlight).toBeUndefined();
		expect(end(rich, steps).alphaFlight).toBeDefined();
		expect(pile(end(rich, steps))).toBe(5);
		// Let go of half way, nothing is spent.
		const half = end(rich, fly(rich, rules, HOLDS.mend * 0.7, HOLD));
		expect(half.hangarHold?.heldMs).toBeGreaterThan(0);
		const off = end(half, fly(half, rules, 200));
		expect([pile(off), off.hangarHold]).toEqual([5, undefined]);
	});

	it('is for a whole jet in its stall', () => {
		const half = atPart('guns', 15, 50);
		const torn: Run = { ...half, alphaHangar: { ...half.alphaHangar!, stage: 2 } };
		expect(rules.alphaHangar!.code.partNow(torn, rules)).toBeNull();
		expect(useOffer(torn, rules)).toBe('mendAlpha');
		expect(driveOffer(half, rules)).toBeNull();
	});

	it('shoots harder, sends more missiles and takes more, a clear step each', () => {
		const levelled = (n: number) =>
			inAir(
				flying(
					rules,
					rolledOut(
						rules,
						besideJet(rules, { ...READY, levels: { guns: n, missiles: n, shields: n } })
					)
				),
				{ x: 0, y: 200, z: 0 }
			);
		const felt = [0, 1, 2].map((n) => {
			const run = levelled(n);
			const shot = fly(run, rules, 3000, (_, t) => ({ missile: () => t === 0 }));
			const launched = shot.reduce((sum, s) => sum + (s.missiles?.launched ?? 0), 0);
			let hits = 0;
			let now = run;
			while (now.alphaFlight?.phase === 'fly' && hits < 20) {
				now = applyHit(now, { victim: { kind: 'pilot' }, damage: 0.5, invid: 'scout' }, rules).run;
				hits++;
			}
			return { launched, hits, hull: rules.alphaHangar!.flight.hullOf(run) };
		});
		expect(felt).toEqual([
			{ launched: 12, hits: 6, hull: { level: 6, max: 6 } },
			{ launched: 18, hits: 9, hull: { level: 9, max: 9 } },
			{ launched: 24, hits: 14, hull: { level: 14, max: 14 } }
		]);
	}, 30_000);

	it('kills a Scout in fewer rounds at each level', () => {
		const rounds = [0, 1, 2].map((guns) => {
			const jet = besideJet(rules, { ...READY, levels: { ...NO_ALPHA_LEVELS, guns } });
			const air = inAir(flying(rules, rolledOut(rules, jet)), { x: 0, y: 60, z: -200 });
			// One standing in the open, the jet's nose on it.
			const scout = {
				...scoutAt(rules.scouts!.world, { x: 0, z: 40 }, Math.PI, 1),
				guest: true as const
			};
			const q = air.craft.orientation;
			const body = scoutBody(scout).center;
			const down = Math.atan2(60 - body.y, body.z + 200);
			const orientation = { ...q, x: Math.sin(down / 2), y: 0, z: 0, w: Math.cos(down / 2) };
			const craft = { ...air.craft, orientation };
			let run: Run = { ...air, craft, craftBefore: craft, scouts: [scout] };
			let hits = 0;
			for (let t = 0; t < 90 && run.scouts![0]!.health.left > 0; t++) {
				const step = fly(run, rules, 10, () => ({ fire: () => true }))[0]!;
				if (step.run.scouts![0]!.health.left < run.scouts![0]!.health.left) hits++;
				run = step.run;
			}
			return hits;
		});
		expect(rounds).toEqual([6, 4, 2]);
	}, 30_000);

	it('keeps what was bought, and the pile, when it is shot down', () => {
		const levels = { guns: 1, missiles: 2, shields: 1 };
		const up = flying(
			rules,
			rolledOut(rules, besideJet(rules, { ...READY, pile: 4 * can, levels }))
		);
		const lost = applyHit(
			inAir(up, { x: 0, y: 200, z: 0 }),
			{ victim: { kind: 'pilot' }, damage: 99, invid: 'scout' },
			rules
		).run;
		expect(lost.alphaHangar).toMatchObject({ stage: 2, levels, pile: 4 * can });
	}, 30_000);

	it('can be had with one big upgrade in an ordinary eight-wave run, and not all of it', () => {
		const sum = (n: readonly number[]) => n.reduce((a, b) => a + b, 0);
		const scrap = SCRAP.start + 7 * SCRAP.wave;
		const repair = sum(ALPHA_HANGAR.stages);
		const [first, big] = ALPHA_PILE.prices;
		expect(partPrice(undefined, 'guns')).toEqual(first);
		expect(repair + first.scrap + big.scrap).toBeLessThanOrEqual(scrap);
		expect(repair + 2 * (first.scrap + big.scrap)).toBeGreaterThan(scrap);
		// One way up takes no more than the hive holds after one wave; a belt is most of a first level.
		expect(first.cans + big.cans).toBeLessThanOrEqual(HIVE.cans.many);
	});
});
