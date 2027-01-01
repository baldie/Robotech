/** One worker of ./validate (#4068): every arm in its own towns, a town at a time, each run kept as it is made. */
import process from 'node:process';
import { writeWhole } from '../invid/swarm/optimize.checkpoint';
import { seedsOf } from '../invid/swarm/v2/scorecard.manifest';
import { causesOf, countsOf } from '../invid/swarm/v2/trial.cause';
import { rowOf } from '../invid/swarm/v2/trial.report';
import { groundOf, stage } from '../invid/swarm/v2/trial.sites';
import { audit, tell } from '../invid/swarm/v2/trial.tell';
import { sha } from './plan';
import { fileOf, pickedIn, readRow, tasksOf, type Share } from './validate';

const { dir, towns } = JSON.parse(process.argv[2]!) as Share;
const { manifest, weights } = pickedIn(dir);
const seeds = seedsOf('validation', { purpose: 'play', manifest });
const played = manifest.played!.validation;
for (const town of towns) {
	for (const task of tasksOf(played).filter((t) => t.case.town === town)) {
		if (readRow(dir, task)) continue;
		const { case: c, arm, twice } = task;
		const seed = seeds.get(c.town)!;
		const { fixture, faults } = stage(c, groundOf(seed));
		if (!fixture || faults.length) throw new Error(`${c.id}: ${faults.join('; ')}`);
		const told = (twice ? audit : tell)(c, fixture, seed, { arm, artifact: weights });
		const { digest, again } = told.encounter;
		if (again !== null && again !== digest) throw new Error(`${arm}/${c.id}: went another way`);
		const row = rowOf(told, countsOf(causesOf(told)));
		writeWhole(
			fileOf(dir, task),
			`{"checksum":"${sha(JSON.stringify(row))}","row":${JSON.stringify(row)}}\n`
		);
	}
	console.log(`${town}: played`);
}
