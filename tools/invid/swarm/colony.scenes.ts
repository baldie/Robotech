/**
 * The dust, smoke, birds and losses of ./colony.md in the real Earth town (#4056): one
 * short scene for each, the tests' own and the command's (`colony.inject.ts --scene`).
 * Each is plain hands on a clock, and nothing in it reads the run.
 */
import type { Producer } from '../../../src/core/earth/colony/producers';
import { withColony } from '../../../src/core/earth/colony';
import { RINGS } from '../../../src/core/earth/land';
import { scoutAt, type Scout } from '../../../src/core/earth/scout';
import type { Spot } from '../../../src/core/earth/openGround';
import { STEP_MS } from '../../../src/core/loop';
import { placePilot } from '../../../src/core/onfoot/placePilot';
import { applyHit, stepRun, type Run, type RunRules, type RunStep } from '../../../src/core/run';
import { beginRun, handsAt, make, rulesFor } from './runner';
import type { Beat } from './cases';

/** Open sand, east of the town and past its last street. */
export const SAND_X = RINGS.spine + RINGS.sand[1] + 20;
/** The middle of the main street's west half, clear for a good way round. */
export const STREET: Spot = { x: -120, z: 0 };
const FAR: Spot = { x: 0, z: -400 };

export const SCENES = ['dust', 'bail', 'mine', 'flock', 'loss'] as const;
export type SceneName = (typeof SCENES)[number];

/** Where the hit in `loss` comes from: right on it. */
const HIT = { ...STREET, y: 1 };

export interface Scene {
	readonly rules: RunRules;
	readonly run: Run;
	readonly script: readonly Beat[];
	/** What happens to the run between two steps, before tick `t`: a hit from out of the town. */
	readonly before?: ((run: Run, t: number, rules: RunRules) => Run) | undefined;
	readonly ticks: number;
}

/** A Scout at `at`, looking at `to`. */
export const looking = (rules: RunRules, at: Spot, to: Spot, id = 1): Scout =>
	scoutAt(rules.scouts!.world, at, Math.atan2(to.x - at.x, to.z - at.z), id);

/** On the sand at `ride` m/s, heading away along z: the throttle held for `held` ticks, off it (Get off) at `off`. */
function onSand(ride: number, held: number, off?: number) {
	const c = make({ scenario: 'ride', town: 5, rng: 1, scouts: 1 });
	const rules = rulesFor(c);
	const run = beginRun({ ...c, player: { x: SAND_X, z: 0, yaw: 0, ride } }, rules);
	const script: Beat[] = [
		{ from: 0, ticks: held, foot: { gas: true } },
		...(off === undefined ? [] : [{ from: off, ticks: 1, press: ['exit' as const] }])
	];
	return { rules, run, script };
}
/** Nobody about, the pilot on foot at `at`. */
function onFoot(at: Spot, yaw = 0) {
	const c = make({ scenario: 'stand', town: 5, rng: 1, scouts: 1 });
	const rules = rulesFor(c);
	const run = placePilot(beginRun(c, rules), rules, { ...at, y: 0 }, yaw);
	return { rules, run };
}

/** One mine at `at`, going off by itself `ticks` from now. */
export const mineAt = (run: Run, at: Spot, ticks: number): Run => ({
	...run,
	mines: {
		...{ held: false, next: 1 },
		set: [
			{
				...{ id: 0, at: { ...at, y: 0 }, yaw: 0 },
				...{ setAt: -60_000, goesAt: run.clock + ticks * STEP_MS }
			}
		]
	}
});

/** `name`'s scene, on a town of its own, with no evidence kept in it yet. */
export function sceneOf(name: SceneName): Scene {
	if (name === 'dust' || name === 'bail') {
		const { rules, run, script } = onSand(45, 60, name === 'bail' ? 60 : undefined);
		const watcher = looking(rules, { x: SAND_X - 45, z: 40 }, { x: SAND_X, z: 40 });
		return { rules, script, ticks: 600, run: { ...run, scouts: [watcher] } };
	}
	if (name === 'mine') {
		const { rules, run } = onFoot(FAR);
		const watcher = looking(rules, { x: STREET.x - 30, z: 0 }, STREET);
		const mined = mineAt({ ...run, scouts: [watcher] }, STREET, 5);
		return { rules, script: [], ticks: 300, run: mined };
	}
	if (name === 'flock') {
		// The first flock sits on the roof nearest the start; the pilot fires at the sky beside it.
		const { rules, run } = onFoot(FAR);
		const { x, z, yaw } = rules.birds!.at[0]!;
		const out = (off: number) => ({ x: x + Math.sin(yaw) * off, z: z + Math.cos(yaw) * off });
		const placed = placePilot(run, rules, { ...out(5), y: 0 }, yaw);
		return {
			...{ rules, ticks: 300, script: [{ from: 5, ticks: 1, press: ['shoot'] }] },
			run: {
				...placed,
				foot: { ...placed.foot!, pitch: 1.2 },
				scouts: [looking(rules, out(22), { x, z })]
			}
		};
	}
	const { rules, run } = onFoot(FAR);
	const scouts = [
		looking(rules, { x: STREET.x - 20, z: 0 }, STREET, 1),
		looking(rules, STREET, FAR, 2)
	];
	return {
		...{ rules, script: [], ticks: 240, run: { ...run, scouts } },
		before: (now, t, r) =>
			t === 10
				? applyHit(now, { victim: { kind: 'scout', id: 2 }, damage: 99, source: HIT }, r).run
				: now
	};
}
/** `scene` with the evidence kept, by all the game's producers unless told which. */
export const evident = (scene: Scene, producers?: readonly Producer[]): Scene => ({
	...scene,
	rules: withColony(scene.rules, producers)
});

/** Every step of `scene`, or its first `ticks`. */
export function playScene({ rules, run, script, before, ticks: all }: Scene, ticks = all) {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(before?.(run, t, rules) ?? run, handsAt(script, t), rules);
		steps.push(step);
		run = step.run;
	}
	return steps;
}
