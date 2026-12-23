import { fileURLToPath } from 'node:url';
import { gen3Policy, validGen3 } from '../../../src/core/guide/regultGen3';
import type { Experiment } from '../../../src/core/guide/regultLab';
import { controllers } from '../occlusion/scenario';
import { begin, encounters, play, sites, KINDS, SCRIPTS } from '../gen3/encounters';
import tables from '../gen3/run2.json';
import { watch } from './watch';

export async function course(seed: number) {
	const base = await controllers();
	if (!base.gen1 || !base.gen2) throw Error('Missing learned controller');
	const labs: Record<string, Experiment | null> = { ...base };
	for (const table of Object.values(tables)) {
		if (!validGen3(table)) throw Error('Invalid Gen 3 table');
		labs[table.id] = { ...base.gen1, gen3: gen3Policy(table) };
	}
	const streets = sites(seed, { open: 1, edge: 1, blocked: 1 });
	for (const k of KINDS)
		if (!streets.some((s) => s.kind === k)) throw Error(`Missing ${k} site for seed ${seed}`);
	return encounters(streets, SCRIPTS.train).flatMap((e) =>
		Object.entries(labs).map(([policy, lab]) => {
			const check = watch();
			let loop: ReturnType<typeof check>;
			const { out } = play(e, begin(e), lab, 25000, {
				tick({ after, trace, sees, legal }) {
					const { x, z } = after.lead.position;
					loop ??= check({
						ms: after.ms,
						x,
						z,
						sees,
						fired: legal > 0,
						winding: trace.gun === 'winding up',
						retreat: (after.lead.roam?.retreat?.phase ?? 'none') !== 'none',
						seeking:
							!sees &&
							(trace.proposal?.choice === 'search' ||
								(!trace.proposal && !!after.lead.roam?.alert?.at && trace.action === 'wander')) &&
							Math.hypot(x - trace.waypoint.x, z - trace.waypoint.z) > 5
					});
				}
			});
			return {
				seed,
				scenario: e.id,
				policy,
				armed: e.armed,
				weak: e.weak,
				firstMs: out.firstMs,
				bursts: out.bursts,
				dead: out.dead,
				loop: loop ?? null
			};
		})
	);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const seeds = process.argv.slice(2).map(Number);
	for (const seed of seeds.length ? seeds : [3]) {
		if (!Number.isSafeInteger(seed)) throw Error('Expected integer city seeds');
		const rows = await course(seed);
		console.log(JSON.stringify(rows));
		if (rows.some((r) => r.loop)) process.exitCode = 1;
	}
}
