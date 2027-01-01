/** The study's lock (../invid/swarm/v2/scorecard.locked.json) held against the code that is really here (#4068). */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { REFERENCE } from '../../src/core/earth/instincts';
import { codeNow } from '../invid/swarm/optimize.checkpoint';
import {
	lockHash,
	manifestFaults,
	SHUT,
	type Manifest,
	type Pin
} from '../invid/swarm/v2/scorecard.manifest';
import { KIND_NAMES } from '../invid/swarm/v2/scorecard.plan';
import { HANDSET } from '../invid/swarm/v2/trial.play';
import { scriptHash } from '../invid/swarm/v2/trial.scripts';
import { sha } from './plan';

/** `lockHash` of the lock this search goes by. */
export const LOCK = 'cb5e6d91a08f3a04';
const V2 = fileURLToPath(new URL('../invid/swarm/v2/', import.meta.url));

/** The pins as the code here makes them, each as `pilot.ts` made the lock's. */
export function pinsNow(): Readonly<Record<Pin, string>> {
	const files = readdirSync(V2).filter(
		(f) => /^(trial|scorecard)\.[a-z.]*ts$/.test(f) && !f.includes('.test.')
	);
	const tools = files.sort().map((f) => [f, sha(readFileSync(join(V2, f), 'utf8'))]);
	return {
		game: codeNow().code,
		tools: sha(JSON.stringify(tools)),
		directed: sha(JSON.stringify(REFERENCE)),
		reference: sha(JSON.stringify([HANDSET.table, HANDSET.curious])),
		node: sha(process.version)
	};
}

/** Why nothing may be played by `lock` here: nothing, if all of it is as it was locked. */
export function lockFaults(lock: Manifest, pins = pinsNow(), wanted = LOCK): string[] {
	const scripts = Object.fromEntries(SHUT.flatMap((s) => KIND_NAMES.map((k) => scriptHash(k, s))));
	return [
		...manifestFaults(lock, 'locked'),
		...(lockHash(lock) === wanted ? [] : [`it is lock ${lockHash(lock)}, not ${wanted}`]),
		...(Object.keys(pins) as Pin[]).flatMap((p) =>
			pins[p] === lock.pins[p] ? [] : [`${p} is not as it was locked`]
		),
		...Object.entries(scripts).flatMap(([id, hash]) =>
			lock.scripts[id] === hash ? [] : [`script ${id} is not as it was locked`]
		)
	];
}

export const readLock = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Manifest;
/** The lock in `file`. Throws unless the code here is what it pins. */
export function heldLock(file: string): Manifest {
	const lock = readLock(file);
	const faults = lockFaults(lock);
	if (faults.length) throw new Error(`The lock does not hold here. ${faults.join('; ')}`);
	return lock;
}
