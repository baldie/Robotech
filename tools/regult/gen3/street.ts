/**
 * David's #2671 street under a Gen 3 table (#2672), which never trained on it:
 * the same start, in the city and mirrored, hurt and whole, against the three
 * policies a device can pick.
 *
 *   npx tsx tools/regult/gen3/street.ts --policy mem=table.json [--salts 4]
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import gen1 from '../../../src/core/guide/regultPolicy.json';
import { gen3Policy, validGen3 } from '../../../src/core/guide/regultGen3';
import type { Experiment } from '../../../src/core/guide/regultLab';
import { controllers, encounter, streetEdge } from '../occlusion/scenario';

async function main(args: readonly string[]) {
	const at = args.indexOf('--salts');
	const salts = at < 0 ? 4 : Number(args[at + 1]);
	if (!(salts > 0)) throw new Error('--salts needs a number over 0');
	const labs: Record<string, Experiment | null> = { ...(await controllers()) };
	args.forEach((a, i) => {
		if (a !== '--policy') return;
		const [name, path] = args[i + 1]!.split('=') as [string, string];
		const table: unknown = JSON.parse(readFileSync(path, 'utf8'));
		if (!validGen3(table)) throw new Error(`Malformed Gen 3 table: ${path}`);
		labs[name] = { policy: gen1, alarms: () => [], gen3: gen3Policy(table) };
	});
	const scenes = [streetEdge(), streetEdge({ mirror: true })];
	console.log(
		'| Policy | Runs | First shot (s) | Clear rounds | Looks | Empty | Most empty in a row | Reversals |'
	);
	console.log('|---|---|---|---|---|---|---|---|');
	for (const [name, lab] of Object.entries(labs)) {
		const runs = scenes.flatMap((scene) =>
			[4, 6].flatMap((hull) =>
				Array.from({ length: salts }, (_, salt) => encounter(scene, scene.lead(hull, salt), lab))
			)
		);
		const range = (f: (r: (typeof runs)[number]) => number) => {
			const v = runs.map(f);
			const [lo, hi] = [Math.min(...v), Math.max(...v)].map((n) => Number(n.toFixed(1)));
			return lo === hi ? `${lo}` : `${lo} to ${hi}`;
		};
		const shot = runs.filter((r) => r.firstShotMs !== null).length;
		console.log(
			`| ${[
				name,
				runs.length,
				`${range((r) => (r.firstShotMs ?? Infinity) / 1000)}${shot < runs.length ? ` (${shot} fired)` : ''}`,
				range((r) => r.legalShots),
				range((r) => r.looks),
				range((r) => r.emptyLooks),
				range((r) => r.emptyRun),
				range((r) => r.reversals)
			].join(' | ')} |`
		);
	}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
	await main(process.argv.slice(2));
