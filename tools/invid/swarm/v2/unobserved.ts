/**
 * Nobody there (#4053, ./colony.md): the real Earth step with no quarry in it, for tools alone.
 *
 * `stepRun` is the game's own, and nothing in `src/` knows of this but the pose viewer, which shows it (#4065). It works through
 * what a run is already made of:
 *
 * - **No body.** `withoutPilot` takes the pilot and any drive out of the run. No door, plant,
 *   mine, engine, gun, pickup or claw then has anybody to meet.
 * - **No quarry.** `RunRules` brings the dust's code with it, and the step asks that code
 *   whether an Invid can see its quarry before it hands one over. `unobserved` answers for the
 *   one point that stands for the missing player: never. So a Scout's own step is given
 *   `null`, "nobody", and not somebody far away.
 * - **No waves** and no story: nothing comes, and nothing ends, by itself.
 *
 * A `Run` cannot be without a craft, so there is still a point in the record: the
 * placeholder. `leaksOf` fails the run if it ever moves, if it was not kept from an Invid that
 * could have been handed it, or if any Invid shows a sign of a player or an order.
 */
import type { Vec3 } from '../../../../src/core/math';
import type { Run, RunRules, RunStep } from '../../../../src/core/run';
import { scoutUp } from '../../../../src/core/earth/scout';
import type { ScoutTold } from '../../../../src/core/earth/swarm';

/** Where the record says the missing player is. Any two must give the same colony. */
export type Placeholder = Vec3;

export interface Unobserved {
	readonly rules: RunRules;
	/** How often an Invid was refused the quarry since this was last asked. */
	readonly refused: () => number;
}

/** `rules` for a town with nobody in it but the Invid. `at` must be where the run's placeholder is. */
export function unobserved(rules: RunRules, at: Placeholder): Unobserved {
	const { storm } = rules;
	if (!storm || !rules.scouts) throw new Error('Only the Earth town has a colony to leave alone');
	let refused = 0;
	const stormHides: typeof storm.stormHides = (a, b) => {
		// Any two others are hidden from each other by the dust, as ever.
		if (b.x !== at.x || b.z !== at.z) return storm.stormHides(a, b);
		refused++;
		return true;
	};
	return {
		rules: {
			...rules,
			storm: { ...storm, stormHides },
			// Both would bring somebody, or something, that this script did not.
			...{ invid: null, opening: null },
			// The player's supplies: what is lost of them turns up again, off to one side of the player.
			...{ scrap: null, cells: null }
		},
		refused: () => {
			const n = refused;
			refused = 0;
			return n;
		}
	};
}

/** `run` with nobody in it: the craft its record cannot be without lies still at `at`. */
export function withoutPilot(run: Run, at: Placeholder): Run {
	const still = { ...run.craft, position: { ...at }, speed: 0 };
	const out: { -readonly [K in keyof Run]: Run[K] } = {
		...run,
		...{ craft: still, craftBefore: still, foot: null, footBefore: null },
		waves: null
	};
	for (const key of ['drive', 'scrap', 'regis', 'opening'] as const) delete out[key];
	return out;
}

/** The world of `run` and all that is in it, less what the placeholder is written in: the craft, and the space mission's note of it. */
export function worldOf(run: Run): Partial<Run> {
	const out: { -readonly [K in keyof Run]?: Run[K] } = { ...run };
	for (const key of ['craft', 'craftBefore', 'mission', 'missionBefore'] as const) delete out[key];
	return out;
}

/** What only a player, or a word from a leader, can have given a Scout. */
const NOT_ITS_OWN: readonly ScoutTold['stimulus'][] = [
	...(['quarry', 'glimpse', 'engine', 'shot', 'blow'] as const)
];

/** Everything in `step` that says there was a player after all. `refused` is `Unobserved.refused` for this step. */
export function leaksOf(was: Run, step: RunStep, at: Placeholder, refused: number): string[] {
	const { run } = step;
	const out: string[] = [];
	const { x, y, z } = run.craft.position;
	if (x !== at.x || y !== at.y || z !== at.z) out.push('the placeholder moved');
	if (run.foot || run.drive) out.push('somebody is in the run');
	if (run.waves || step.waves) out.push('a wave');
	if (run.death.mia) out.push('a player was lost');
	const up = (was.scouts ?? []).filter(scoutUp).length;
	if (refused < up) out.push(`${up} Invid, and the quarry kept from ${refused}`);
	if (step.blaster?.ping || step.blaster?.shot || step.armour?.shot) out.push('a shot');
	if (step.noticed) out.push('a player was noticed');
	if (step.orders?.length) out.push('an order');
	if (step.scouts?.spotted) out.push('a quarry was spotted');
	if (step.scouts?.fired) out.push('discs at a quarry');
	for (const s of run.scouts ?? []) {
		if (s.kind) out.push(`${s.id} is no Scout`);
		if (s.told) out.push(`${s.id} is under orders`);
		if (s.alert.sees || s.alert.state === 'spotted') out.push(`${s.id} has a quarry`);
		if (s.alert.shot) out.push(`${s.id} was shot`);
		if (s.claw) out.push(`${s.id} strikes at somebody`);
	}
	for (const m of step.minds ?? [])
		if (NOT_ITS_OWN.includes(m.stimulus)) out.push(`${m.id} goes by a ${m.stimulus}`);
	return out;
}
