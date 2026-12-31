// World evidence in the real Earth town (#4052): the tick contract of ./colony.md, held to.
import { describe, expect, it } from 'vitest';
import { PILOT } from '../../../src/core/onfoot/pilot';
import { SHOULDER } from '../../../src/core/onfoot/camera';
import { placePilot } from '../../../src/core/onfoot/placePilot';
import { Panes } from '../../../src/core/city/glass';
import { COLONY_CODE, PRODUCERS, withColony } from '../../../src/core/earth/colony';
import { LIMITS } from '../../../src/core/earth/colony/evidence';
import type { Told } from '../../../src/core/earth/colony/producers';
import { enforcerAt } from '../../../src/core/earth/enforcer';
import { royalAt } from '../../../src/core/earth/royal';
import { scoutAt } from '../../../src/core/earth/scout';
import { soldierAt } from '../../../src/core/earth/soldier';
import { trooperAt } from '../../../src/core/earth/trooper';
import { clearLine } from '../../../src/core/guide/alert';
import { STEP_MS } from '../../../src/core/loop';
import type { Run, RunRules, RunStep } from '../../../src/core/run';
import type { Beat } from './cases';
import {
	faultsIn,
	injected,
	playOn,
	scripted,
	shots,
	withoutColony,
	type Injected
} from './colony.inject';
import { beginRun, make, rulesFor } from './runner';

const CASE = make({ scenario: 'stand', town: 5, rng: 1, scouts: 3, soldiers: 1 });
/** The case from its start, on a town of its own: a town keeps what was broken in it. */
function begin(script: readonly Injected[] | null = []): { rules: RunRules; run: Run } {
	const plain = rulesFor(CASE);
	const rules = script ? injected(plain, script) : plain;
	return { rules, run: beginRun(CASE, rules) };
}
const plain = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
const last = (steps: readonly RunStep[]): Run => steps.at(-1)!.run;
const sealedIn = (steps: readonly RunStep[]) =>
	steps.flatMap(({ run }) => run.colony!.sealed.map((o) => o.key));

/** Right by the first of them, so that it is sure to be made out. */
const by = (run: Run) => ({ ...run.scouts![0]!.position, y: 1 });
const HERE = by(begin(null).run);
const bang = (tick: number, key: string, more: Partial<Injected> = {}): Injected => ({
	...{ tick, key, at: HERE },
	channels: { flash: { strength: 0.5, reach: 60 }, sight: { strength: 0.3, reach: 60 } },
	...more
});

describe('with it on, the game goes just as without (#4052)', () => {
	it('to the last field, shots felt and heard by the old paths and all: none is alerted again', () => {
		const script = [bang(9, 'a', { life: 40, danger: true }), bang(30, 'b')];
		const [off, on] = [begin(null), begin(script)];
		const without = playOn(off.run, off.rules, shots(4), 200);
		const withIt = playOn(on.run, on.rules, shots(4), 200);
		withIt.forEach((step, t) => {
			const bare = { ...step, run: withoutColony(step.run) };
			expect(plain(bare), `tick ${t}`).toEqual(plain(without[t]));
		});
		expect(last(without).scouts!.some((s) => s.alert.state !== 'unaware')).toBe(true);
		expect(withIt.some(({ run }) => run.scouts!.some((s) => s.senses?.length))).toBe(true);
	});

	it('leaves nothing in a run whose rules have none of it', () => {
		const { rules, run } = begin(null);
		expect(rules.scouts).not.toHaveProperty('colony');
		for (const { run: now } of playOn(run, rules, shots(1), 30)) {
			expect(now).not.toHaveProperty('colony');
			for (const s of now.scouts!) expect(s).not.toHaveProperty('senses');
		}
		const step: RunStep = { run, contact: null, hit: null };
		expect(COLONY_CODE.sealed(run, step, rules)).toBe(step);
	});
});

describe('replay', () => {
	const SCRIPT = [
		bang(6, 'smoke', { life: 60 }),
		bang(20, 'late', { delay: 25 }),
		...Array.from({ length: LIMITS.pending + 1 }, (_, k) => bang(22, `n${k}`))
	];

	it('goes on the same from the middle of it all, out of JSON', () => {
		const { rules, run } = begin(SCRIPT);
		const whole = playOn(run, rules, shots(3), 90);
		// Tick 30: smoke in the air, one yet to happen, and the second shot's round on its way.
		const half = begin(SCRIPT);
		const at30 = last(playOn(half.run, half.rules, shots(3), 30));
		expect([at30.colony!.waiting.length, at30.colony!.patches.length]).toEqual([2, 1]);
		const on = playOn(plain(at30) as Run, half.rules, shots(3), 60, 30);
		expect(on.map((s) => plain(s.run.colony))).toEqual(
			whole.slice(30).map((s) => plain(s.run.colony))
		);
		expect(plain(last(on))).toEqual(plain(last(whole)));
	});

	it('is the same with everything reported the other way round, and drops the same 65th', () => {
		const [a, b] = [begin(SCRIPT), begin([...SCRIPT].reverse())];
		const [one, two] = [a, b].map(({ run, rules }) => playOn(run, rules, shots(3), 60));
		expect(plain(last(two!))).toEqual(plain(last(one!)));
		// The late one took a place as well: two too many.
		expect(last(one!).colony!.dropped).toEqual({ script: 2 });
		const { rules, run } = begin(SCRIPT);
		const backward = withColony(rules, [scripted(SCRIPT), ...[...PRODUCERS].reverse()]);
		expect(plain(last(playOn(run, backward, shots(3), 60)))).toEqual(plain(last(one!)));
	});

	it('starts from nothing in a new run', () => {
		const { rules, run } = begin(SCRIPT);
		expect(last(playOn(run, rules, shots(1), 30)).colony!.tick).toBe(30);
		const again = beginRun(CASE, rules);
		expect(again).not.toHaveProperty('colony');
		expect(last(playOn(again, rules, [], 6)).colony).toMatchObject({ tick: 6, dropped: {} });
	});
});

describe('the tick (#4052)', () => {
	it('hands a producer the whole of the step, with nothing still to come', () => {
		const told: Told[] = [];
		const { rules, run } = begin(null);
		const watching = withColony(rules, [(t) => (told.push(t), [])]);
		const pane = target(rules, run);
		const steps = playOn(aimedAt(run, rules, pane, SHOOTERS[0]!), watching, FIRE, 40);
		expect(told).toHaveLength(40);
		steps.forEach(({ run: now, ...step }, t) => {
			const { run: seen, ...rest } = told[t]!.step;
			for (const k of new Set([...Object.keys(step), ...Object.keys(rest)]) as Set<
				keyof typeof rest
			>)
				expect(rest[k], `tick ${t}, ${k}`).toBe(step[k]);
			expect(plain(withoutColony(now)), `tick ${t}`).toEqual(plain(withoutColony(seen)));
		});
		// Among the last things in a step: the glass, then the birds.
		expect(steps.some((s) => s.glass?.broke.length)).toBe(true);
		expect(steps.some((s) => s.birds?.startled.length)).toBe(true);
	});

	it('has a mine going off after everybody has moved, and the one it sets off, each once and on its own tick', () => {
		const { rules, run } = begin(null);
		const at = run.scouts![0]!.position;
		const spots = [at, { ...at, x: at.x + 1 }];
		const mines = {
			...{ held: false, next: 2 },
			set: spots.map((p, id) => ({
				...{ id, at: p, yaw: 0, setAt: -60_000 },
				// Only the first is due; the other waits on it.
				...(id ? { setAt: run.clock } : { goesAt: run.clock + 5 * STEP_MS })
			}))
		};
		const watching = withColony(rules, [
			({ step }) =>
				(step.mines?.blew ?? []).map((p) => ({
					...{ source: 'blast' as const, key: `mine:${p.x}`, at: p, danger: true as const },
					channels: { sound: { strength: 1, reach: 150 } }
				}))
		]);
		const steps = playOn({ ...run, mines }, watching, [], 120);
		const blew = steps.map((s) => s.mines?.blew?.length ?? 0);
		expect(blew.filter((n) => n)).toEqual([1, 1]);
		expect(steps.map((s) => s.run.colony!.sealed.length)).toEqual(blew);
	});

	it('keeps shots of one tick apart, and the next has none of them', () => {
		const { rules, run } = begin([bang(3, 'one'), bang(3, 'two')]);
		const steps = playOn(run, rules, [], 4);
		expect(steps.map((s) => s.run.colony!.sealed.map((o) => o.key))).toEqual([
			...[[], [], ['one', 'two']],
			[]
		]);
		const heard = steps.map((s) => s.run.scouts![0]!.senses?.length ?? 0);
		expect(heard).toEqual([0, 0, 2, 0]);
	});

	it('stands still with the world: nothing ages, happens or is lost', () => {
		const { rules, run } = begin([bang(3, 'smoke', { life: 30 }), bang(3, 'late', { delay: 2 })]);
		const now = last(playOn(run, rules, [], 3));
		const dead: Run = { ...now, death: { ...now.death, mia: { at: HERE } as never } };
		const held = last(playOn(dead, rules, [], 50));
		expect(held.clock).toBeCloseTo(now.clock + 50 * STEP_MS);
		expect(held.colony).toBe(now.colony);
		expect(held.scouts!.map((s) => s.senses)).toEqual(now.scouts!.map((s) => s.senses));
		const on = playOn({ ...held, death: now.death }, rules, [], 2);
		expect(sealedIn(on)).toEqual(['late']);
		expect(last(on).colony!.tick).toBe(5);
	});

	it('gives nothing of it to another who comes by the same id, nor to the next wave', () => {
		const { rules, run } = begin([bang(3, 'smoke', { life: 30 }), bang(3, 'late', { delay: 3 })]);
		const now = last(playOn(run, rules, [], 3));
		const [first, ...rest] = now.scouts!;
		expect(first!.senses).toHaveLength(1);
		// Another by its id, far off.
		const other = { ...run.scouts![0]!, position: { x: 400, y: 0, z: 400 } };
		expect(other).not.toHaveProperty('senses');
		const swapped = last(playOn({ ...now, scouts: [other, ...rest] }, rules, [], 1));
		expect(swapped.scouts![0]).not.toHaveProperty('senses');

		const wave = (index: number) => ({ index }) as unknown as NonNullable<Run['waves']>;
		const was = { ...now, waves: wave(1) };
		const step: RunStep = { run: { ...now, waves: wave(2) }, contact: null, hit: null };
		const next = COLONY_CODE.sealed(was, step, rules).run;
		expect(next.colony).toMatchObject({ tick: 4, sealed: [], waiting: [], patches: [] });
		for (const s of next.scouts!) expect(s).not.toHaveProperty('senses');
	});

	it('tells none of its own doing, and stays out of a shared world and the opening', () => {
		const { rules, run } = begin([bang(1, 'mine', { by: 1 })]);
		const [me, ...rest] = last(playOn(run, rules, [], 1)).scouts!;
		expect(me).not.toHaveProperty('senses');
		expect(rest.length).toBeGreaterThan(0);
		for (const more of [{ others: { onFoot: [], racks: [] } }, { opening: {} as never }]) {
			const step: RunStep = { run: { ...run, ...more }, contact: null, hit: null };
			expect(COLONY_CODE.sealed(run, step, rules)).toBe(step);
		}
	});
});

/** One press, on the first tick. */
const FIRE: readonly Beat[] = [{ from: 0, ticks: 1, press: ['shoot'] }];
/** A window on town 5's street, a Scout that looks at it, and three places round the corner from the Scout to shoot it from. */
const PANE = '0.0.1.148.22';
const WATCHER = { x: -262.9, z: -5.4, heading: -2.88 };
const SHOOTERS = [
	{ x: -215.2, z: 18.6 },
	{ x: -224.3, z: -36.4 },
	{ x: -217.1, z: -39.8 }
];
type Spot = (typeof SHOOTERS)[number];

function target(rules: RunRules, run: Run) {
	const { layout } = rules.scouts!.world;
	const panes = layout.buildings.flatMap((_, id) => new Panes(layout).ofBuilding(id));
	const pane = panes.find((p) => p.id === PANE);
	expect(pane, 'the window is still there: if the town has changed, pick another').toBeDefined();
	expect(run.broken ?? []).not.toContain(PANE);
	return pane!;
}
/** The pilot at `from`, the window under the reticle, which is over the right shoulder. */
function aimedAt(run: Run, rules: RunRules, pane: ReturnType<typeof target>, from: Spot): Run {
	const [x, z] = [pane.x - from.x, pane.z - from.z];
	const off = Math.hypot(x, z);
	const placed = placePilot(
		run,
		rules,
		{ ...from, y: 0 },
		Math.atan2(x, z) - Math.asin(SHOULDER.right / off)
	);
	const pitch = Math.atan2(pane.y - (PILOT.height - 0.12 + SHOULDER.up), off);
	return { ...placed, foot: { ...placed.foot!, pitch } };
}

describe('a shooter it cannot see (#4052)', () => {
	/** The Scout alone, and the window shot out from `from`: up to when its glass goes. */
	function shotFrom(from: Spot) {
		const { rules, run } = begin();
		const { world } = rules.scouts!;
		const watcher = scoutAt(world, WATCHER, WATCHER.heading);
		const pane = target(rules, run);
		// No birds: a shot sends up those near it, and that is ./colony.scenes.test's (#4056).
		const placed = { ...aimedAt(run, rules, pane, from), scouts: [watcher], birds: [] };
		const steps = playOn(placed, rules, FIRE, 40);
		const { shot } = steps[0]!.blaster!;
		expect(shot!.pane).toBe(PANE);
		const eye = { ...watcher.position, y: watcher.position.y + 2 };
		expect(clearLine(world.sight, eye, shot!.from), 'the muzzle is out of its sight').toBe(false);
		const goes = steps.findIndex((s) => sealedIn([s]).includes(`pane:${PANE}`));
		// Once the round is there, and not as it is fired.
		expect(goes * STEP_MS).toBeGreaterThanOrEqual(shot!.travelMs - STEP_MS);
		// By then it has walked on: stood back where it looks at the window, as the glass goes.
		const [seen] = playOn({ ...steps[goes - 1]!.run, scouts: [watcher] }, rules, [], 1);
		return { shot: shot!, steps, went: seen!.run.colony!, scout: seen!.run.scouts![0]! };
	}

	it('is nowhere in what a Scout by the window makes of it: from three places, it is the same', () => {
		const all = SHOOTERS.map(shotFrom);
		for (const { steps, went, scout, shot } of all) {
			// Both happened, once each, and the world's side has the muzzle.
			expect(sealedIn(steps)).toEqual(['hand:muzzle', `pane:${PANE}`]);
			expect(steps[0]!.run.colony!.sealed[0]!.cue.at).toEqual(shot.from);
			// The strike itself says nothing of it.
			expect(went.sealed.map((o) => o.key)).toEqual([`pane:${PANE}`]);
			expect(Object.keys(went.sealed[0]!)).toEqual([
				'id',
				'source',
				'key',
				'onset',
				'danger',
				'cue'
			]);
			expect(scout.senses).toEqual([
				{
					by: ['sight'],
					where: { kind: 'patch', x: -264, z: -16, radius: 4 },
					salience: 0.46,
					age: 0
				}
			]);
			expect(scout.alert).toMatchObject({ state: 'unaware' });
			for (const { run } of steps)
				expect(run.scouts![0]!.alert).toMatchObject({ state: 'unaware' });
		}
		expect(new Set(all.map(({ shot }) => Math.round(shot.from.x))).size).toBe(3);
		expect(new Set(all.map(({ scout }) => JSON.stringify(scout))).size).toBe(1);
	});
});

describe('each kind of them, of one thing that happens (#4058)', () => {
	/** One of each round a spot on the street, a bang, and the pilot at `pilot`: what each made of it. */
	function round(pilot: Spot, scoutShake = false) {
		const { rules: bare, run } = begin(null);
		const { world } = bare.scouts!;
		const from = { x: WATCHER.x, z: WATCHER.z };
		const up = trooperAt(world, from, WATCHER.heading, 4, true);
		const scouts = [
			scoutAt(world, from, WATCHER.heading, 1),
			soldierAt(world, from, WATCHER.heading, 2),
			trooperAt(world, from, WATCHER.heading, 3),
			{ ...up, trooper: { ...up.trooper!, phase: 'up' as const } },
			enforcerAt(world, from, WATCHER.heading, 5),
			royalAt(world, from, WATCHER.heading, 6, 0, 'pink'),
			royalAt(world, from, WATCHER.heading, 7, 0, 'green')
		];
		const off = (d: number) => ({
			x: from.x + Math.sin(WATCHER.heading) * d,
			y: 0.2,
			z: from.z + Math.cos(WATCHER.heading) * d
		});
		const rules = injected(
			bare,
			[
				bang(1, 'blast', {
					at: off(8),
					channels: {
						flash: { strength: 0.8, reach: 60 },
						sound: { strength: 0.8, reach: 150 },
						shake: { strength: 1, reach: 150 }
					}
				})
			],
			{ scoutShake }
		);
		const now = { ...placePilot(run, rules, { ...pilot, y: 0 }, 0), scouts };
		const step: RunStep = { run: now, contact: null, hit: null };
		return COLONY_CODE.sealed(now, step, rules).run.scouts!.map((s) => s.senses ?? []);
	}

	it('goes by its own senses, and a Scout feels the ground only in the trial', () => {
		const by = (all: ReturnType<typeof round>) => all.map((o) => o.flatMap((x) => x.by));
		const plainly = [['flash'], ['flash', 'sound'], ['shake'], ['flash'], ['flash']];
		const royals = [['flash'], ['flash']];
		expect(by(round(SHOOTERS[0]!))).toEqual([...plainly, ...royals]);
		expect(by(round(SHOOTERS[0]!, true))).toEqual([
			['flash', 'shake'],
			...plainly.slice(1),
			...royals
		]);
	});

	it('is the same wherever the pilot nobody can see has got to', () => {
		const [first, ...rest] = SHOOTERS.map((at) => round(at));
		for (const other of rest) expect(other).toEqual(first);
	});
});

describe('the hand blaster', () => {
	it('says nothing on an empty press, and only that it fired when it hits nothing', () => {
		const { rules, run } = begin();
		// Seven presses, the charge being six: the last clicks.
		const up = { ...run, foot: { ...run.foot!, pitch: 1.2 } };
		const steps = playOn(up, rules, shots(7, 15), 110);
		expect(steps.filter((s) => s.blaster?.cue === 'dry')).not.toHaveLength(0);
		const fired = steps.filter((s) => s.blaster?.shot);
		expect(fired.every((s) => s.blaster!.shot!.lands === 'none')).toBe(true);
		expect(sealedIn(steps)).toEqual(fired.map(() => 'hand:muzzle'));
	});

	it('breaks a window once: the next round goes in through it, and is no breaking', () => {
		const { rules, run } = begin();
		const pane = target(rules, run);
		const alone = { ...aimedAt(run, rules, pane, SHOOTERS[0]!), scouts: [] };
		const steps = playOn(alone, rules, shots(3), 120);
		const fired = steps.flatMap((s) => s.blaster?.shot ?? []);
		expect(fired.map((s) => s.pane)).toEqual([PANE, undefined, undefined]);
		const sealed = sealedIn(steps);
		expect(sealed.filter((k) => k === 'hand:muzzle')).toHaveLength(3);
		expect(sealed.filter((k) => k.startsWith('pane:'))).toEqual([`pane:${PANE}`]);
		expect(sealed.filter((k) => k === 'hand:strike')).toHaveLength(
			fired.filter((s) => s.lands === 'world').length - 1
		);
	});

	it('marks what the old paths have told already', () => {
		const { rules, run } = begin();
		const at = run.scouts![0]!.position;
		const near = placePilot(run, rules, { ...at, x: at.x + 6 }, 0);
		const [step] = playOn(near, rules, FIRE, 1);
		const [felt] = step!.run.scouts![0]!.senses!;
		expect(felt).toMatchObject({ echo: true });
		expect(felt!.by).toContain('pulse');
	});
});

describe('a script', () => {
	it('is refused with the reason when it is not right', () => {
		expect(faultsIn([bang(1, 'ok')])).toEqual([]);
		const bad = [
			bang(0, 'tick'),
			bang(1, ''),
			bang(1, 'life', { life: 1.5 }),
			bang(1, 'at', { at: { x: NaN, y: 0, z: 0 } }),
			bang(1, 'none', { channels: {} }),
			bang(1, 'loud', { channels: { sound: { strength: 2, reach: 10 } } }),
			bang(1, 'what', { channels: { smell: { strength: 1, reach: 10 } } as never })
		];
		for (const f of bad) expect(faultsIn([f]), f.key).toHaveLength(1);
		expect(() => scripted(bad)).toThrow('tick');
	});
});
