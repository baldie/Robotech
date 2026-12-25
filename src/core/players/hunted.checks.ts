/** What the tests of whom the Intruders hunt share (#3031): players and one Intruder at a crossing of the shipped city, in Veritechs or on foot. */
import { intruder, pilotAt } from '../foes/footStomp.checks';
import type { Lead } from '../guide/lead';
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import type { Run, RunRules } from '../run';
import { deathless } from './stepWorld.checks';
import { createWorld, joinWorld, stepWorld, type World } from './world';

/** An officer in the crossing, facing +z, who has spotted nobody yet. */
export function watcher(r: RunRules = deathless): Lead {
	const foe = intruder({ role: 'officer' }, r);
	const roam = { ...foe.roam! };
	delete (roam as { alert?: unknown }).alert;
	return { ...foe, roam };
}

/** A player stood in their Guardian at `at` on the street, its nose on `foe`. */
export function guardianAt(foe: Lead, at: Vec3, r: RunRules = deathless): Run {
	const run = pilotAt(foe, at, r);
	const position = { ...at, y: 7.9 };
	const orientation = lookRotation({ x: foe.position.x - at.x, y: 0, z: foe.position.z - at.z });
	const craft = { ...run.craft, position, orientation, speed: 0 };
	return {
		...run,
		foot: null,
		footBefore: null,
		mode: { ...run.mode!, park: 0, canopy: 0 },
		craft,
		craftBefore: craft
	};
}

/** `runs` in one world, by name, the first of them stepped first. */
export function worldOf(runs: Readonly<Record<string, Run>>): World {
	const [first, ...rest] = Object.entries(runs);
	return rest.reduce((w, [id, run]) => joinWorld(w, id, run), createWorld(first![1], first![0]));
}

/** `world` after `n` ticks, nobody touching a thing, and the world of each tick. */
export function wait(
	world: World,
	n: number,
	r: RunRules = deathless,
	still: ReadonlySet<string> = new Set()
) {
	const steps = [];
	for (let t = 0; t < n; t++) {
		const out = stepWorld(world, {}, r, still);
		world = out.world;
		steps.push(out);
	}
	return { world, steps, events: steps.flatMap((s) => s.events) };
}
