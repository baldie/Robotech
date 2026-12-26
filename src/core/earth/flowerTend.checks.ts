// What the tests of the Invid tending the Flowers of Life share (#3228): one
// sent to a patch, and what they do there over a while, visit by visit.
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Patch } from './flowers';
import { scoutAt, type Scout, type ScoutWorld } from './scout';
import { apart, hunt } from './scout.checks';

/** One time a Scout was bent over a patch, ms. */
export interface Visit {
	readonly who: number;
	readonly patch: number;
	readonly from: number;
	readonly to: number;
}

/** The patch nearest to `s`. */
export const nearestPatch = (patches: readonly Patch[], s: Scout): number =>
	patches.reduce(
		(best, p, k) => (apart(p, s.position) < apart(patches[best]!, s.position) ? k : best),
		0
	);

/** Every visit in `steps`, a step's Scouts at a time. */
export function visitsIn(patches: readonly Patch[], steps: readonly (readonly Scout[])[]): Visit[] {
	const done: Visit[] = [];
	const on = new Map<number, Visit>();
	steps.forEach((scouts, k) => {
		for (const s of scouts) {
			const was = on.get(s.id);
			if (s.mind.tends)
				on.set(s.id, {
					who: s.id,
					patch: was?.patch ?? nearestPatch(patches, s),
					from: was?.from ?? k * STEP_MS,
					to: k * STEP_MS
				});
			else if (was) {
				done.push(was);
				on.delete(s.id);
			}
		}
	});
	return [...done, ...on.values()];
}

/** The longest a body in `steps` went without moving `far` m, ms. */
export function longestStill(steps: readonly (readonly Scout[])[], far = 1): number {
	const from = new Map<number, { at: Vec3; k: number }>();
	let most = 0;
	steps.forEach((scouts, k) => {
		for (const s of scouts) {
			const was = from.get(s.id);
			if (!was || apart(was.at, s.position) > far) from.set(s.id, { at: s.position, k });
			else most = Math.max(most, (k - was.k) * STEP_MS);
		}
	});
	return most;
}

/** A Scout that has just bent over `patch`, come to it from the side `turn` (radians) of it. */
export function tender(world: ScoutWorld, patch: Patch, turn: number): Scout {
	const start = { x: patch.x - Math.sin(turn) * 9, z: patch.z - Math.cos(turn) * 9 };
	const scout = scoutAt(world, start, turn);
	const next = world.places.rounds.findIndex((p) => p.look.x === patch.x && p.look.z === patch.z);
	const sent = { ...scout, mind: { ...scout.mind, next: Math.max(0, next) } };
	return hunt(sent, world, 6, null, (s) => !!s.scout.mind.tends).scout;
}
