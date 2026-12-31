/**
 * The colony scorecard's command (#4055, ./scorecard.md). It plays nothing and opens no
 * protected town.
 *
 *   npx tsx tools/invid/swarm/v2/scorecard.ts --controls                      # made-up colonies, sound and broken, axis by axis
 *   npx tsx tools/invid/swarm/v2/scorecard.ts --cell development-01/relay/n5l0 --temper herd
 *   npx tsx tools/invid/swarm/v2/scorecard.ts --check [file] [--stage locked]
 *   npx tsx tools/invid/swarm/v2/scorecard.ts --reserve                       # writes scorecard.manifest.json, the towns drawn and unread
 */
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { playArm, stagingsOf, TEMPERS, TOWNS_PLAYED, type TemperName } from './scorecard.checks';
import { cardOf } from './scorecard.judge';
import {
	lockHash,
	manifestFaults,
	reserved,
	type Manifest,
	type Stage
} from './scorecard.manifest';
import { AXES, casesOf, cellOf } from './scorecard.plan';

const FILE = fileURLToPath(new URL('./scorecard.manifest.json', import.meta.url));

function controls() {
	const cases = casesOf('development', TOWNS_PLAYED);
	const stagings = stagingsOf(cases);
	console.log(['', 'composite', ...AXES].join('\t'));
	for (const name of Object.keys(TEMPERS) as TemperName[]) {
		const card = cardOf('candidate', cases, stagings, playArm('candidate', TEMPERS[name]));
		const cells = [card.composite, ...AXES.map((a) => card.axes[a])];
		console.log([name, ...cells.map((n) => n?.toFixed(3) ?? 'none')].join('\t'));
	}
}

function cell(name: string, temper: string) {
	if (!(temper in TEMPERS)) throw new Error(`No temper ${temper}`);
	const cases = casesOf('development', TOWNS_PLAYED).filter((c) => cellOf(c) === name);
	if (!cases.length) throw new Error(`No cell ${name}`);
	const { town, kind } = cases[0]!;
	const runs = playArm('candidate', TEMPERS[temper as TemperName], {
		towns: [town],
		kinds: [kind]
	});
	const card = cardOf('candidate', cases, stagingsOf(cases), runs);
	const { scored, guard } = card.cells[0] ?? {};
	console.log(
		JSON.stringify({ cell: name, temper, scored, guard, broken: card.broken, hard: card.hard })
	);
}

function check(file: string, stage: string) {
	if (!['reserved', 'locked', 'picked'].includes(stage)) throw new Error(`No stage ${stage}`);
	const m = JSON.parse(readFileSync(file, 'utf8')) as Manifest;
	const faults = manifestFaults(m, stage as Stage);
	for (const f of faults) console.log(f);
	console.log(faults.length ? `not ${stage}` : `${stage}, ${lockHash(m)}`);
	if (faults.length) process.exitCode = 1;
}

function main(args: readonly string[]) {
	const after = (word: string) => {
		const next = args.includes(word) ? args[args.indexOf(word) + 1] : undefined;
		return next?.startsWith('--') ? undefined : next;
	};
	if (args.includes('--controls')) controls();
	else if (args.includes('--cell')) cell(after('--cell') ?? '', after('--temper') ?? 'sound');
	else if (args.includes('--check'))
		check(after('--check') ?? FILE, after('--stage') ?? 'reserved');
	else if (args.includes('--reserve')) {
		// Once it is locked, drawing it afresh would throw the lock away.
		const m = reserved();
		const was = JSON.parse(readFileSync(FILE, 'utf8')) as Partial<Manifest>;
		if (was.stagings) throw new Error('It is locked');
		writeFileSync(FILE, `${JSON.stringify(m, null, '\t')}\n`);
		console.log(`${m.towns.length} towns, ${Object.keys(m.scripts).length} scripts`);
	} else throw new Error('--controls, --cell, --check or --reserve');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
