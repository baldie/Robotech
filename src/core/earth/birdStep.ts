/**
 * The birds' part of `stepRun` (#3239; where they sit and how they fly is
 * ./birds): what this step was loud enough, or near enough, to send a flock up.
 *
 * It only ever reads the step and writes the flocks. Nothing here makes a noise
 * or a pulse, so no Invid can learn anything from a bird, but in a tool's run with
 * the colony's evidence on (./colony/life, #4056).
 */
import type { Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';
import { flocksAtStart, stepFlocks, type BirdTuning, type Perch, type Scare } from './birds';
import { scoutUp } from './scout';

/** The birds' rules, on Earth alone. */
export interface BirdRules {
	readonly tuning: BirdTuning;
	/** Their own code, as the flowers' is: only a run on Earth loads it. */
	readonly code: typeof BIRD_CODE;
	/** The town's perches, in `Flock.at`'s order. */
	readonly at: readonly Perch[];
	/** The middle of a house. */
	readonly house: (building: number) => { readonly x: number; readonly z: number };
}

/** Whether what `p` is on has come down, or is coming down. */
function gone(p: Perch, run: Run, rules: RunRules): boolean {
	if (p.kind === 'roof') return !!rules.ruins?.fallen(p.of);
	const breaks = run.street?.breaks;
	return !!breaks && (p.of in breaks.down || p.of in breaks.gone);
}

/** All that scares them this step but an Invid coming near: a blast is a blast, whoever set it off. A pilot on foot is not in it, however near. */
function othersOf(step: RunStep, rules: RunRules, kit: BirdRules): Scare[] {
	const { run } = step;
	const t = kit.tuning;
	const out: Scare[] = [];
	const add = (reach: number, spots: readonly { readonly x: number; readonly z: number }[] = []) =>
		out.push(...spots.map(({ x, z }) => ({ x, z, reach })));
	const drive = run.drive;
	if (drive && rules.drive?.code.engineOn(drive)) add(t.engine, [drive]);
	// ...and one rolling on with nobody on it (#3816).
	add(
		t.engine,
		run.cars?.filter((c) => rules.drive?.code.runsLoose(c))
	);
	for (const shot of [step.blaster?.shot, step.armour?.shot]) {
		if (!shot) continue;
		add(t.shot, [shot.from]);
		if (shot.lands !== 'none') add(t.hit, [shot.to]);
	}
	const at = (list: readonly { readonly at: Scare | { x: number; z: number } }[] = []) =>
		list.map((b) => b.at);
	add(t.bang, at(step.missiles?.bursts));
	add(t.bang, at(step.armour?.bursts));
	add(t.bang, at(step.carBlasts));
	add(t.bang, at(step.street?.blasts));
	add(t.bang, step.mines?.blew);
	add(
		t.bang,
		step.ruins?.events?.filter((e) => e.kind === 'fall').map((e) => kit.house(e.building))
	);
	return out;
}

/** ...and with them. */
function scaresOf(step: RunStep, rules: RunRules, kit: BirdRules): Scare[] {
	const invid = (step.run.scouts ?? []).filter(scoutUp);
	const reach = kit.tuning.invid;
	const by = invid.map(({ position: { x, z } }): Scare => ({ x, z, reach }));
	return [...othersOf(step, rules, kit), ...by];
}

/** Whether `step` had something but an Invid coming near in it to send up a flock on `p` (#4056, ./colony/life). */
export function scaredByOthers(step: RunStep, rules: RunRules, p: Perch): boolean {
	const kit = rules.birds;
	if (!kit) return false;
	const near = (s: Scare) => Math.hypot(s.x - p.x, s.z - p.z) <= s.reach;
	return gone(p, step.run, rules) || othersOf(step, rules, kit).some(near);
}

/** `step` with every flock it scared gone up, and where each burst from (#3467). */
function startled(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const kit = rules.birds;
	if (!kit || !run.birds) return step;
	const birds = stepFlocks(
		run.birds,
		kit.at,
		scaresOf(step, rules, kit),
		(p) => gone(p, run, rules),
		run.clock,
		kit.tuning
	);
	if (birds === run.birds) return step;
	const tookOff: Vec3[] = [];
	for (let k = 0; k < birds.length; k++) {
		const next = birds[k]!;
		if (next !== run.birds[k] && next.from !== undefined) {
			const { x, y, z } = kit.at[next.from]!;
			tookOff.push({ x, y, z });
		}
	}
	return {
		...step,
		run: { ...run, birds },
		...(tookOff.length ? { birds: { startled: tookOff } } : {})
	};
}

/** What `RunRules.birds` brings with it, for `stepRun`. */
export const BIRD_CODE = { flocksAtStart, startled } as const;
