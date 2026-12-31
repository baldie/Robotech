/**
 * What on this step the pilot on foot reacts to (#4082, ./reactions): a window
 * they are about to go through, and whatever went off or came down close by.
 * Read off the step once everything in it has happened (core/run `stepRun`);
 * nothing of the run but `Pilot.reaction` changes for it.
 */
import { panesPassed } from '../city/glassClear';
import type { Pane } from '../city/glass';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { RunRules, RunStep } from '../run';
import { standsOpen } from './openWindows';
import type { Pilot, PilotTuning } from './pilot';
import { FLINCH, GLASS_GUARD, reactTo } from './reactions';
import { suitPressOf } from './suitRadar';

/** How near (m) each has to come down to be flinched at: a blast, a round, a foe's landing, a Destroid's shell. */
export const CLOSE = { blast: 16, round: 5, thud: 14, shell: 60 } as const;

/** An Invid lands hard from this fast (m/s down): earth/tremors `TREMOR.hard`. */
export const HARD_LANDING = 6;

/** Somewhere something went off or came down, and how near is close by (m). */
export interface Bang {
	readonly at: Vec3;
	readonly near: number;
}

/** All that the others' `steps` of a tick did with a bang (core/players/world), theirs to hear too. */
export const bangsOfAll = (steps: readonly RunStep[]): Bang[] => steps.flatMap((s) => bangsOf(s));

/** All of `step` that goes off or comes down with a bang. `fire`: the foes', if another's step fired it. */
export function bangsOf(step: RunStep, fire: RunStep['intruderFire'] = step.intruderFire): Bang[] {
	const out: Bang[] = [];
	const add = (near: number, all: readonly Vec3[] | undefined) => {
		for (const at of all ?? []) out.push({ at, near });
	};
	const { scouts } = step;
	add(CLOSE.blast, fire?.blasts);
	add(
		CLOSE.round,
		fire?.shots.filter((s) => s.lands === 'world').map((s) => s.to)
	);
	add(CLOSE.blast, step.mines?.blew);
	add(CLOSE.blast, scouts?.bursts);
	add(
		CLOSE.blast,
		[...(step.carBlasts ?? []), ...(step.street?.blasts ?? [])].map((b) => b.at)
	);
	add(
		CLOSE.blast,
		[
			...(step.missiles?.bursts ?? []),
			...(step.armour?.bursts ?? []),
			...(scouts?.discs ?? [])
		].map((b) => b.at)
	);
	add(CLOSE.shell, step.beacon?.landed);
	add(
		CLOSE.thud,
		(step.events ?? []).flatMap((e) => (e.kind === 'land' ? [e.at] : []))
	);
	add(
		CLOSE.thud,
		(step.tremors ?? []).flatMap((t) =>
			t.kind === 'crash' || (t.kind === 'land' && t.speed >= HARD_LANDING) ? [t.at] : []
		)
	);
	return out;
}

/** Whether they are stood, or crouched, with nothing else to do: `armed`, the hand blaster is up. */
const idles = (p: Pilot, armed: boolean): boolean =>
	p.grounded &&
	Math.hypot(p.vx, p.vz) < FLINCH.still &&
	!armed &&
	!p.slide &&
	// Hands at a job (#4083) are doing something.
	!p.job &&
	!p.tossed &&
	!p.tumble &&
	p.brake === undefined &&
	suitPressOf(p.radar) < 0.01;

/** `p` flinching at the `bangs`, if any was close by and they were idle; else `p` itself. */
export function flinched(p: Pilot, bangs: readonly Bang[], armed: boolean): Pilot {
	if (!bangs.length || !idles(p, armed)) return p;
	const { x, y, z } = p.position;
	const close = ({ at, near }: Bang) => Math.hypot(at.x - x, at.y - y, at.z - z) <= near;
	return bangs.some(close) ? { ...p, reaction: reactTo(p.reaction, { how: 'flinch', ms: 0 }) } : p;
}

/** Whether `p`, as it goes, is through one of the `open` windows within `GLASS_GUARD.ahead` s. */
export function goesThrough(open: readonly Pane[], p: Pilot, tuning: PilotTuning): boolean {
	const G = GLASS_GUARD;
	if (!open.length || (p.grounded && Math.hypot(p.vx, p.vz) < G.run)) return false;
	const dt = STEP_MS / 1000;
	let at = p.position;
	let vy = p.vy;
	for (let t = 0; t < G.ahead; t += dt) {
		if (!p.grounded) vy -= tuning.gravity * dt;
		const to = { x: at.x + p.vx * dt, y: at.y + vy * dt, z: at.z + p.vz * dt };
		const fits = ({ y, height }: Pane) =>
			to.y + tuning.stepUp >= y - height / 2 && to.y + tuning.headroom <= y + height / 2 + G.over;
		if (panesPassed(open, at, to, tuning.height).some(fits)) return true;
		at = to;
	}
	return false;
}

/** `p` with no reaction. */
function settled(p: Pilot): Pilot {
	const { reaction: _, ...rest } = p;
	void _;
	return rest;
}

/**
 * `step` with what its pilot on foot does for the glass and the blasts of it,
 * everything having happened. `armed`: the hand blaster is up, which is something
 * to do. `broken`: the run's broken panes.
 */
export function reacted(
	step: RunStep,
	rules: RunRules,
	armed: boolean,
	broken: ReadonlySet<string> | null
): RunStep {
	const { run } = step;
	const { foot } = run;
	if (!foot || !rules.foot) return step;
	const now = reactedAs(foot, step, rules, armed, broken);
	return now === foot ? step : { ...step, run: { ...run, foot: now } };
}

function reactedAs(
	foot: Pilot,
	step: RunStep,
	rules: RunRules,
	armed: boolean,
	broken: ReadonlySet<string> | null
): Pilot {
	const { run } = step;
	// In a car, on a Cyclone or in its armour they have their own.
	if (run.drive) return foot.reaction ? settled(foot) : foot;
	if (run.death.mia) return foot;
	const { tuning } = rules.foot!;
	const { x, z } = foot.position;
	const speed = Math.hypot(foot.vx, foot.vz);
	let p = foot;
	// A shot is something to do, as a step is.
	if (armed && p.reaction?.how === 'flinch') p = settled(p);
	if (broken && rules.windows && (!p.grounded || speed >= GLASS_GUARD.run)) {
		const open = rules.windows
			.near(x, z, 0.5 + speed * GLASS_GUARD.ahead)
			.filter((w) => standsOpen(w, broken) && !rules.ruins?.fallen(Number.parseInt(w.id, 10)));
		if (goesThrough(open, p, tuning))
			p = { ...p, reaction: reactTo(p.reaction, { how: 'glass', ms: 0 }) };
	}
	return flinched(p, bangsOf(step, run.others?.worldMoved?.fire ?? step.intruderFire), armed);
}
