/**
 * What the development towns are in the game as it is (#4053): a fingerprint of each, so a
 * colony run can say whether it was played on the ground it was measured on.
 *
 * ../protocol.manifest.json is v1's, of the towns as they were at its freeze, and stays as it
 * is: every one of them has been laid out anew since. These are the same 24 development seeds.
 * No other split is opened here, or named.
 *
 *   npx tsx tools/invid/swarm/v2/towns.ts --write   # towns.json, by the game as it is
 *   npx tsx tools/invid/swarm/v2/towns.ts --check   # which have moved since
 *
 * A town that has moved is no fault of whoever moved it, and no test fails for it: it is said in
 * the record of every run on it, and `--write` is for whoever measures next.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { TOWNS, seedsOf } from '../protocol';
import { revision, rulesFor } from '../runner';
import pinned from './towns.json';

export interface TownPrint {
	readonly town: string;
	/** Of its seed, as v1's manifest has it. */
	readonly seed: string;
	/** Of all that is laid out in it: streets, houses, props, plants, yards. */
	readonly layout: string;
	/** Of where a Scout has business: its rounds, and the places it looks in. */
	readonly places: string;
	readonly rounds: number;
	readonly plants: number;
}

const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** `town` as the game lays it now. */
export function printOf(town: string, seed: number): TownPrint {
	const rules = rulesFor({ town: seed, words: '', rng: 1, death: false, soldiers: 0 });
	const { layout, places } = rules.scouts!.world;
	return {
		town,
		seed: createHash('sha256').update(`${TOWNS.master}:${seed}`).digest('hex').slice(0, 16),
		layout: sha(layout).slice(0, 16),
		places: sha(places).slice(0, 16),
		rounds: places.rounds.length,
		plants: places.rounds.filter((p) => p.plant !== undefined).length
	};
}

/** What of `now` is not as it was pinned: nothing, if the town is the one that was measured. */
export function movedIn(now: TownPrint, pins: readonly TownPrint[] = pinned.towns): string[] {
	const was = pins.find((t) => t.town === now.town);
	if (!was) return ['nobody has pinned it'];
	return (Object.keys(now) as (keyof TownPrint)[]).filter((k) => now[k] !== was[k]);
}

function main(args: readonly string[]) {
	const now = [...seedsOf('development', { purpose: 'course' })].map(([t, s]) => printOf(t, s));
	if (args.includes('--write')) {
		const { revision: by, dirty } = revision();
		const file = fileURLToPath(new URL('./towns.json', import.meta.url));
		writeFileSync(file, `${JSON.stringify({ revision: by, dirty, towns: now }, null, '\t')}\n`);
		console.log(`${now.length} towns, ${new Set(now.map((t) => t.layout)).size} layouts`);
		return;
	}
	const moved = now.filter((t) => movedIn(t).length);
	for (const t of moved) console.log(`${t.town}: ${movedIn(t).join(', ')} moved`);
	console.log(
		`${now.length - moved.length} of ${now.length} are as they were at ${pinned.revision}`
	);
	if (moved.length) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
