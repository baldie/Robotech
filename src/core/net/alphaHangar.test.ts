// The hangar with the Alpha Fighter in it, in a run (#4362): the cloth pulled, the jet
// paid for, as the game does it, through `stepRun`, `stepWorld` and a server's rules.
import { describe, expect, it } from 'vitest';
import { ALPHA_HANGAR, type AlphaHangar } from '../earth/alphaHangar';
import { pickShotHangar } from '../earth/alphaHangarPose';
import { CELLS } from '../earth/cells';
import { spotFrom } from '../earth/garage';
import { dataOf, townOf } from '../earth/scout.checks';
import { drop, type Item } from '../hand/hand';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { stepEvents } from '../players/events';
import { code, hands } from '../players/hands.checks';
import { createWorld, joinWorld, SOLO, stepWorld, type World } from '../players/world';
import {
	activeHold,
	driveOffer,
	offersBike,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { useChips } from '../../ui/hud/chips';
import { buildCityRules } from './cityRules';
import { jsonUnsafe, throughJson } from './json.checks';
import { createLocalServer } from './server';
import { startRun, type StartStage } from './start';
import { viewOf } from './view';

const ON = '&alphahives=on';
const rulesOf = (more = ON, seed = 5): RunRules =>
	buildCityRules(dataOf(seed, more), code, { sim: townOf(seed, more).sim });
const rules = rulesOf();

const STILL = hands();
/** The Use down, from its press on; the sticks pushed, to see whether they move anybody. */
const HOLD = (walking = false) => {
	let first = true;
	return hands({
		exit: () => {
			const was = first;
			first = false;
			return was;
		},
		exitHeld: () => true,
		...(walking ? { foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) } : {})
	});
};
/** The hangar's rules; the test fails here with none. */
function kit() {
	expect(rules.alphaHangar, 'the town has the hangar').toBeTruthy();
	return rules.alphaHangar!;
}
/** The run with nobody about, `scrap` on the pilot, and them a step off the jet's nose, facing it. */
function atJet(scrap = 0, hangar: Partial<AlphaHangar> = {}): Run {
	const h = kit().at;
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	expect(run.alphaHangar).toEqual({ stage: 0, paid: 0 });
	const { x, z } = spotFrom(h, 0, ALPHA_HANGAR.alpha + 5.1 + 0.9);
	return placePilot(
		{
			...run,
			scouts: [],
			scrap: { ...run.scrap!, have: scrap },
			alphaHangar: { ...run.alphaHangar!, ...hangar }
		},
		rules,
		{ x, y: 0, z },
		h.yaw + Math.PI
	);
}
function play(run: Run, ms: number, input: RunInput = STILL, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms / STEP_MS; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const end = (steps: readonly RunStep[]) => steps.at(-1)!.run;
const told = (steps: readonly RunStep[]) => steps.flatMap((s) => s.alphaHangar ?? []);
const onMap = (run: Run) => rules.alphaHangar!.code.hangarOnRadar(run, rules);
/** Its cloth long off. */
const BARE = { uncoveredAt: -60_000 };
const LONG = Math.max(HOLDS.uncover, HOLDS.mend) + 400;

describe('the Alpha Fighter’s hangar in a run (#4362)', () => {
	it('is there with the switch, and nowhere without it', () => {
		expect(kit().at).toBe(townOf(5, ON).sim.layout.hangar);
		expect(rulesOf('').alphaHangar ?? null).toBeNull();
		expect(startRun(rulesOf(''), { from: 'deck', speed: 0, stages: [] }).alphaHangar).toBe(
			undefined
		);
	});

	it('stops whoever walks in from the street at the jet, which they have walked up to', () => {
		const { at: h } = kit();
		const from = spotFrom(h, 0, ALPHA_HANGAR.deep / 2 + 8);
		const run = placePilot(atJet(), rules, { x: from.x, y: 0, z: from.z }, h.yaw + Math.PI);
		const on = end(play(run, 9000, hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) })))
			.foot!.position;
		const off = Math.hypot(on.x - h.x, on.z - h.z);
		expect(off).toBeGreaterThan(ALPHA_HANGAR.alpha + 5);
		expect(off).toBeLessThan(ALPHA_HANGAR.alpha + 7);
	});

	it('has its cloth pulled off by a hold, standing still, and is on the map from then on', () => {
		const run = atJet(40);
		expect(useOffer(run, rules)).toBe('uncover');
		expect(onMap(run)).toBeNull();
		const steps = play(run, LONG, HOLD(true));
		expect(activeHold(steps[40]!.run, rules)).toMatchObject({ action: 'uncover' });
		expect(told(steps)).toHaveLength(1);
		expect(told(steps)[0]).toMatchObject({ uncovered: true });
		const k = steps.findIndex((s) => s.alphaHangar);
		expect(k * STEP_MS).toBeGreaterThan(HOLDS.uncover - HOLDS.press - 100);
		expect(steps[k]!.run.alphaHangar!.uncoveredAt).toBe(steps[k]!.run.clock);
		const [a, b] = [run.foot!.position, steps[k]!.run.foot!.position];
		expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.05);
		const { at: h } = kit();
		expect(onMap(end(steps))).toMatchObject({ x: h.x, z: h.z });
		// The same press pays for nothing: the scrap is all there.
		expect(end(steps).scrap!.have).toBe(40);
		expect(end(steps).alphaHangar).toMatchObject({ stage: 0, paid: 0 });
	});

	it('starts the pull again from nothing once let go', () => {
		const half = end(play(atJet(), HOLDS.uncover * 0.7, HOLD()));
		expect(half.hangarHold?.heldMs).toBeGreaterThan(0);
		const let_ = end(play(half, 50));
		expect(let_.hangarHold).toBeUndefined();
		const again = play(let_, HOLDS.uncover * 0.7, HOLD());
		expect(told(again)).toEqual([]);
		expect(end(again).alphaHangar!.uncoveredAt).toBeUndefined();
	});

	it('is repaired by three payments, each a hold of its own, for 30 scrap in all', () => {
		let run = atJet(35, BARE);
		const have: number[] = [];
		for (const stage of [1, 2, 3]) {
			expect(useOffer(run, rules)).toBe('mendAlpha');
			const steps = play(run, LONG, HOLD());
			expect(told(steps)).toMatchObject([{ stage, paid: ALPHA_HANGAR.stages[stage - 1] }]);
			// Their hands are in it while they hold, and heard at it as at a salvage.
			expect(steps[40]!.run.foot!.job).toMatchObject({ how: 'scrap' });
			expect(steps[40]!.scrap?.working).toBeDefined();
			run = end(play(end(steps), 100));
			expect(run.alphaHangar).toMatchObject({ stage, paid: 0 });
			have.push(run.scrap!.have);
		}
		expect(have).toEqual([27, 17, 5]);
		// Ready: there is no more to do to it but get in (#4473).
		expect(useOffer(run, rules)).toBe('in');
		expect(told(play(run, LONG, HOLD()))).toEqual([]);
	});

	it('takes what the pilot has toward a stage, and with nothing says what it needs', () => {
		const some = end(play(atJet(5, BARE), LONG, HOLD()));
		expect(some.alphaHangar).toMatchObject({ stage: 0, paid: 5 });
		expect(some.scrap!.have).toBe(0);
		const code = rules.alphaHangar!.code;
		expect(code.hangarOfferPrice(some.alphaHangar)).toBe(3);
		const let_ = end(play(some, 100));
		expect(useOffer(let_, rules)).toBe('mendShort');
		const after = play(let_, LONG, HOLD());
		expect(told(after)).toEqual([]);
		expect(end(after).alphaHangar).toEqual(let_.alphaHangar);
	});

	it('stirs the Beta’s cloth when it is touched, and never takes it off', () => {
		const { at: h } = kit();
		const { x, z } = spotFrom(h, 6.2, ALPHA_HANGAR.beta);
		const by = placePilot(atJet(40), rules, { x, y: 0, z }, h.yaw - Math.PI / 2);
		const steps = play(by, 2500, hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) }));
		expect(told(steps).length).toBeGreaterThan(0);
		expect(told(steps).every((t) => t.stirred && !t.uncovered)).toBe(true);
		const held = play(end(steps), LONG, HOLD());
		expect(useOffer(end(steps), rules)).toBeNull();
		expect(end(held).alphaHangar!.uncoveredAt).toBeUndefined();
		expect(end(held).scrap!.have).toBe(40);
	});

	it('is covered again in a new run', () => {
		expect(end(play(atJet(0), LONG, HOLD())).alphaHangar!.uncoveredAt).toBeDefined();
		const next = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		expect(next.alphaHangar).toEqual({ stage: 0, paid: 0 });
	});

	it('is one for everybody: one pulls the cloth, both pay out of their own scrap, both are told', () => {
		const start = atJet(6);
		let world: World = joinWorld(createWorld(start, 'ada'), 'ben', atJet(9));
		const heard: string[] = [];
		const go = (ms: number, inputs: Record<string, RunInput>) => {
			for (let t = 0; t < ms / STEP_MS; t++) {
				const out = stepWorld(world, inputs, rules);
				world = out.world;
				for (const e of out.events)
					if (e.kind === 'alphaHangar') heard.push(e.who === null ? 'all' : 'one');
			}
		};
		go(LONG, { ada: HOLD(), ben: STILL });
		expect(world.alphaHangar?.uncoveredAt).toBeDefined();
		go(100, { ada: STILL, ben: STILL });
		go(LONG, { ada: HOLD(), ben: STILL });
		expect(world.alphaHangar).toMatchObject({ stage: 0, paid: 6 });
		go(LONG, { ada: STILL, ben: HOLD() });
		expect(world.alphaHangar).toMatchObject({ stage: 1, paid: 0 });
		expect([world.players['ada']!.scrap!.have, world.players['ben']!.scrap!.have]).toEqual([0, 7]);
		expect(heard).toEqual(['all', 'all', 'all']);
	});

	it('goes the same on a server, as plain data', () => {
		const built = createLocalServer({ guardian: code, city: buildCityRules });
		built.receive({ kind: 'world', world: dataOf(5, ON) });
		expect(built.rules!.alphaHangar?.at).toEqual(kit().at);
		const steps = play(atJet(8, BARE), LONG, HOLD());
		const k = steps.findIndex((s) => s.alphaHangar);
		const all = stepEvents(SOLO, steps[k - 1]!.run, steps[k]!, rules);
		expect(all.filter((e) => e.kind === 'alphaHangar')).toMatchObject([{ who: null }]);
		expect(jsonUnsafe(end(steps).alphaHangar)).toEqual([]);
		const view = viewOf(createWorld(end(steps)), SOLO, rules);
		expect(throughJson(view).alphaHangar).toEqual(end(steps).alphaHangar);
	});

	it('is posed by ?shothangar=, a start a server takes', () => {
		const stage = (v: string) => pickShotHangar(`?shothangar=${v}`);
		expect(stage('reveal')).toEqual({ kind: 'hangar', state: 'reveal' });
		expect(stage('teapot')).toBeNull();
		const posed = (v: string) =>
			startRun(rules, { from: 'deck', speed: 0, stages: [stage(v) as StartStage] });
		expect(useOffer(posed('cloth'), rules)).toBe('uncover');
		expect(useOffer(posed('mend1'), rules)).toBe('mendAlpha');
		expect([useOffer(posed('short'), rules), driveOffer(posed('short'), rules)]).toEqual([
			'fill',
			'in'
		]);
		expect(posed('ready').alphaHangar).toMatchObject({ stage: 3 });
	});
});

describe('at the jet with no scrap (#4437)', () => {
	const TAP = hands({ exit: () => true, exitTap: () => true });
	/** ...with the Cyclone parked beside them, `health` left in it, `belt` ticks on them and half a tank. */
	function withBike(belt = 0, health?: number): Run {
		const run = atJet(0, BARE);
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const { at: h } = kit();
		const { x, z } = spotFrom(h, 1.3, ALPHA_HANGAR.alpha + 5.1 + 0.4);
		const full = rules.drive!.tuning.classes.cyclone.health;
		const stood = { id: bike.id, x, y: 0, z, heading: h.yaw, health: health ?? full, dead: false };
		return {
			...run,
			cars: [...(run.cars ?? []).filter((c) => c.id !== bike.id), stood],
			tank: { ...run.tank!, level: CELLS.tank / 2 },
			cells: { ...run.cells!, belt, whole: belt, nextMs: 1e9 }
		};
	}
	/** `run` with `item` lying at the pilot's feet. */
	function lying(run: Run, item: Item): Run {
		const { at: h } = kit();
		const { x, z } = spotFrom(h, -0.3, ALPHA_HANGAR.alpha + 5.1 + 0.5);
		return { ...run, hand: drop(run.hand!, item, { x, y: 0, z }, 0) };
	}

	it('fills the Cyclone’s tank by a hold, and gets on by a tap', () => {
		const run = withBike(CELLS.cell);
		expect([useOffer(run, rules), driveOffer(run, rules)]).toEqual(['fill', 'in']);
		const filled = end(play(run, 1500, HOLD()));
		expect(filled.tank!.level).toBeCloseTo(CELLS.tank / 2 + CELLS.cell);
		expect(filled.cells!.belt).toBe(0);
		expect(filled.drive ?? null).toBeNull();
		expect(end(play(run, STEP_MS, TAP)).drive?.cls).toBe('cyclone');
		// With nothing to pour there is only the getting on, at a press.
		expect(driveOffer(withBike(), rules)).toBe('in');
		expect(end(play(withBike(), STEP_MS, TAP)).drive?.cls).toBe('cyclone');
	});

	it('mends a hurt Cyclone with the kit in hand', () => {
		const hurt = withBike(0, 1);
		const run: Run = { ...hurt, repair: { ...hurt.repair!, toolkit: true } };
		expect(useOffer(run, rules)).toBe('repair');
		expect(activeHold(run, rules)).toMatchObject({ action: 'repair' });
	});

	it('picks up what lies there', () => {
		const run = lying(atJet(0, BARE), { kind: 'kit', heldMs: 0 } as Item);
		expect(useOffer(run, rules)).toBe('pick');
		expect(useOffer(atJet(0, BARE), rules)).toBe('mendShort');
		expect(end(play(run, STEP_MS, TAP)).repair!.toolkit).toBe(true);
	});

	it('with scrap on them, the repair still has the Use before all of it', () => {
		const run = withBike(CELLS.cell);
		const rich: Run = { ...run, scrap: { ...run.scrap!, have: 8 } };
		expect(useOffer(rich, rules)).toBe('mendAlpha');
		const paid = end(play(rich, LONG, HOLD()));
		expect(paid.alphaHangar).toMatchObject({ stage: 1 });
		// The same press pours nothing once the scrap is gone.
		expect(paid.cells!.belt).toBe(CELLS.cell);
		expect(useOffer(end(play(paid, 100)), rules)).toBe('fill');
	});
});

describe('at the jet with something lying at the pilot’s feet and the Cyclone beside them (#4468)', () => {
	const posed = (more: Partial<Run> = {}): Run => ({
		...startRun(rules, {
			from: 'deck',
			speed: 0,
			stages: [pickShotHangar('?shothangar=lying') as StartStage]
		}),
		scouts: [],
		...more
	});
	const cleared = (run: Run): Run => ({ ...run, hand: { ...run.hand!, dropped: [] } });
	const words = (run: Run) => {
		const drive = driveOffer(run, rules);
		const offer = useOffer(run, rules);
		const bike = offersBike(run, rules);
		const price = rules.alphaHangar!.code.hangarOfferPrice(run.alphaHangar);
		return useChips(offer, drive, 'mouse', false, 0, null, bike, price).map(
			(c) => `${c.role}: ${c.word}`
		);
	};
	/** The Use put down, and let go before it is a hold. */
	const tap = (run: Run): Run => {
		const down = hands({ exit: () => true, exitDown: () => true });
		const up = hands({ exitDown: () => false, exitUp: () => true });
		return end(play(end(play(run, STEP_MS, down)), STEP_MS, up));
	};
	const BARED = { alphaHangar: { stage: 0, paid: 0, ...BARE } } as const;

	for (const [name, more, hold] of [
		['covered', {}, 'pressHold: Pull the cloth'],
		['uncovered, with scrap for it', BARED, 'pressHold: Repair · 8 scrap']
	] as const)
		it(`${name}: the prompt’s tap is the pick-up, and a tap picks it up`, () => {
			const run = posed(more);
			const after = tap(run);
			expect(after.repair!.toolkit).toBe(true);
			expect(after.drive ?? null).toBeNull();
			expect(words(run)).toEqual(['tap: Pick up', hold]);
			expect(driveOffer(run, rules)).toBeNull();
			// With nothing lying there the tap is the Cyclone's, as the prompt says.
			expect(words(cleared(run))).toEqual(['tap: Get on', hold]);
			expect(tap(cleared(run)).drive?.cls).toBe('cyclone');
			// The hold is the jet's with or without, and leaves the kit where it lies.
			const held = play(run, LONG, HOLD());
			expect(told(held)).toHaveLength(1);
			expect(end(held).repair!.toolkit).toBe(false);
			expect(end(held).hand!.dropped).toEqual(run.hand!.dropped);
		});
});
