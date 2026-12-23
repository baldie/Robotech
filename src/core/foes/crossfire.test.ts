/**
 * Zentraedi crossfire (#2742): a pod's burst hurts another pod that stands in
 * its way, through `stepRun`, under each mind a Regult can have (#2499).
 */
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { allFoes } from '../body/foes';
import { macrossCity } from '../city/levels';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import type { Box } from '../collision/proxy';
import { createHealth, DAMAGE, isDown, type Health } from '../combat/damage';
import { FOE_SHIELDS } from '../combat/foeShield';
import { EXPERIMENTS } from '../experiments';
import { defaultTuning } from '../flight/model';
import { ALERT, createAlert } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { experimentOf, GENERATIONS, loadGeneration, type Generation } from '../guide/regultLab';
import { roamRules, roamWorld, startRoam, type RoamRules, type RoamShot } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import { rotateVector, sub, type Vec3 } from '../math';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { WAVES } from '../waves/waves';
import { cityWorld } from '../world/city';
import { foeBody } from './bodies';
import { CROSSFIRE, pickCrossfire } from './crossfire';
import { PODS } from './pods';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
const breach = ceilingBreach(layout);
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

/** One long street running along z, and the player hung over it at its far end. */
const I = 8;
const J = 4;
const X = world.xs[I]!;
const Z = world.zs[J]!;
const PLAYER = { x: X, y: 8, z: Z + 60 };
const STAND = 13;

async function roamFor(mind: Generation): Promise<RoamRules> {
	const roam = { ...roamRules(world, undefined, 1, ALERT), pods: PODS };
	const trial = await loadGeneration(mind);
	return trial ? { ...roam, lab: experimentOf(trial, () => []) } : roam;
}

function rules(roam: RoamRules, on: boolean, over: Partial<RunRules> = {}): RunRules {
	return {
		// The player hangs where it is put, so the line of the burst stays put.
		fly: (state) => ({ ...state, position: PLAYER, velocity: { x: 0, y: 0, z: 0 } }),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		arrival: breach,
		lead: leadRoute(breach, boulevardZ(layout, breach)),
		roam,
		waves: WAVES,
		pods: PODS,
		occluders: world.occluders,
		crossfire: on ? CROSSFIRE : null,
		...over
	};
}

/** A Regult on its legs in the street, `d` m from the player, facing it and hunting it. */
function pod(id: number, d: number, roam: RoamRules, health: Health = createHealth('grunt')): Lead {
	const position = { x: X, y: STAND, z: PLAYER.z - d };
	const made = startRoam(
		{
			id,
			travelled: 0,
			position,
			before: position,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: false,
			health,
			role: 'tactical',
			walker: { stand: STAND, grounded: true, stride: 0, hopMs: 0 }
		},
		roam,
		id
	);
	const alert = { ...createAlert(), state: 'spotted' as const, at: PLAYER, sees: true };
	return {
		...made,
		roam: {
			...made.roam!,
			joined: true,
			alert,
			brain: { ...made.roam!.brain, action: 'hunt' }
		}
	};
}

const SHOOTER = 1;
const BYSTANDER = 2;

/** The shooter behind, the other pod in its way: the lead shoots, so it is the one a trial mind drives. */
function lineUp(r: RunRules, health?: Health): Run {
	const base = createRun(r, 'chase', 150);
	return {
		...base,
		craft: { ...base.craft, position: PLAYER },
		lead: pod(SHOOTER, 90, r.roam!),
		// Near enough that its egg fills the line from the one behind it to the player.
		waves: { ...base.waves!, escorts: [pod(BYSTANDER, 55, r.roam!, health)] }
	};
}

/** Whether `p` is on or in `b`, within the step the body may have moved since its boxes were read. */
function touches(b: Box, p: Vec3): boolean {
	const q = b.orientation;
	const l = rotateVector({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, sub(p, b.center));
	const slack = 0.5;
	return (
		Math.abs(l.x) <= b.half.x + slack &&
		Math.abs(l.y) <= b.half.y + slack &&
		Math.abs(l.z) <= b.half.z + slack
	);
}

interface Played {
	readonly run: Run;
	/** Every round that says it struck a foe. */
	readonly struck: RoamShot[];
	readonly downs: number[];
	/** Rounds that ended on the bystander's body, whether or not they say so. */
	readonly stopped: number;
	/** The bystander just before and just after the first round struck it. */
	readonly first: { was: Lead; now: Lead } | null;
}

function play(run: Run, r: RunRules, seconds: number, stop?: (p: Played) => boolean): Played {
	const struck: RoamShot[] = [];
	const downs: number[] = [];
	let first: Played['first'] = null;
	let stopped = 0;
	for (let i = 0; i < seconds * 60; i++) {
		const was = foe(run, BYSTANDER);
		const step = stepRun(run, still, r);
		run = step.run;
		const hits = (step.intruderFire?.shots ?? []).filter((s) => s.foe !== undefined);
		struck.push(...hits);
		const boxes = was ? foeBody(was, PODS) : [];
		for (const s of step.intruderFire?.shots ?? [])
			if (boxes.some((b) => touches(b, s.to))) stopped++;
		for (const e of step.events ?? []) if (e.kind === 'down') downs.push(e.who.foe);
		const now = foe(run, BYSTANDER);
		if (!first && was && now && hits.some((s) => s.foe === BYSTANDER)) first = { was, now };
		if (stop?.({ run, struck, downs, stopped, first })) break;
	}
	return { run, struck, downs, stopped, first };
}

const foe = (run: Run, id: number): Lead | null => allFoes(run).find((f) => f?.id === id) ?? null;

describe('Zentraedi crossfire (#2742)', () => {
	it('is off until its Experimental switch is on', () => {
		expect(pickCrossfire('')).toBeNull();
		expect(pickCrossfire('?crossfire=off')).toBeNull();
		expect(pickCrossfire('?crossfire=on')).toBe(CROSSFIRE);
		const entry = EXPERIMENTS.find((e) => e.param === 'crossfire');
		expect(entry?.label).toBe('Zentraedi crossfire');
		expect(entry?.options.map((o) => o.value)).toEqual([null, 'on']);
	});

	it('bites half as hard as the gun pod', () => {
		expect(CROSSFIRE.damage).toBe(DAMAGE.round / 2);
	});

	for (const mind of GENERATIONS)
		describe(`with a Regult's mind on ${mind}`, () => {
			it('a burst hurts the pod standing in its way, which hunts on; switched off, it does nothing', async () => {
				const roam = await roamFor(mind);
				const r = rules(roam, true);
				const { run, first, struck } = play(lineUp(r), r, 20, (p) => !!p.first);
				expect(first).not.toBeNull();
				expect(struck.every((s) => s.kind === 'pulse')).toBe(true);
				// The mind on trial is the one shooting (#2100: one grounded pod, the lead).
				expect(!!foe(run, SHOOTER)!.roam!.trial).toBe(mind !== 'rules');
				const { was, now } = first!;
				const n = struck.filter((s) => s.foe === BYSTANDER).length;
				expect(now.health.left).toBeCloseTo(was.health.left - n * CROSSFIRE.damage, 9);
				// Nobody turns on anybody: it still has the player, and nobody is credited.
				expect(now.roam!.alert!.at).toEqual(PLAYER);
				expect(now.roam!.alert!.shot).toBeUndefined();
				expect(now.hitBy).toBeUndefined();

				// Off, the rounds stop on it all the same.
				const quiet = rules(roam, false);
				const off = play(lineUp(quiet), quiet, 20);
				expect(off.struck).toEqual([]);
				expect(off.stopped).toBeGreaterThan(0);
				const other = foe(off.run, BYSTANDER)!;
				expect(other.health.left).toBe(other.health.max);
			});
		});

	it('takes the shield first, flaring toward the gun that fired', async () => {
		const r = rules(await roamFor('rules'), true, { foeShields: FOE_SHIELDS });
		const { first } = play(lineUp(r), r, 20, (p) => !!p.first);
		expect(first).not.toBeNull();
		const { now } = first!;
		expect(now.shield).toBeTruthy();
		expect(now.health.left).toBe(now.health.max);
	});

	it('brings down a badly hurt pod, which counts toward the run’s kills', async () => {
		const r = rules(await roamFor('rules'), true);
		const start = lineUp(r, { max: 6, left: DAMAGE.round / 2 });
		const { run, downs } = play(start, r, 20, (p) => p.downs.length > 0);
		expect(downs).toEqual([BYSTANDER]);
		expect(run.waves!.kills).toBe((start.waves!.kills ?? 0) + 1);
		expect(foe(run, BYSTANDER)).toBeNull();
		expect(isDown(foe(run, SHOOTER)!.health)).toBe(false);
	});
});
