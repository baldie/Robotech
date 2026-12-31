/**
 * A cue followed through a run, to read or to keep (#4062, ./colony.trace.md).
 *
 *   npx tsx tools/invid/swarm/colony.trace.cli.ts --id hidden-shot@5
 *   npx tsx tools/invid/swarm/colony.trace.cli.ts --id loss@development-03 --who 1
 *   npx tsx tools/invid/swarm/colony.trace.cli.ts --id late-blast@5 --out test-results/late-blast.json
 *   npx tsx tools/invid/swarm/colony.trace.cli.ts --id all@5
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { linesOf } from './colony.trace';
import { CASE_NAMES, CASES, COMMAND, judge, type CaseName } from './colony.trace.cases';
import { revision } from './runner';

const WORDS = ['id', 'who', 'of', 'from', 'out'];

function main(args: readonly string[]) {
	const said = new Map<string, string>();
	for (let k = 0; k < args.length; k += 2) {
		const name = args[k]!.replace(/^--/, '');
		const value = args[k + 1];
		if (!WORDS.includes(name) || value === undefined)
			throw new Error(`What is ${args[k]}? It takes ${WORDS.map((w) => `--${w}`).join(', ')}`);
		said.set(name, value);
	}
	const whole = (name: string) => {
		const v = said.get(name);
		if (v === undefined) return undefined;
		if (!/^[1-9]\d*$/.test(v)) throw new Error(`--${name} wants a whole number from 1`);
		return Number(v);
	};
	const [name = '', town = '5'] = (said.get('id') ?? '').split('@');
	const names = name === 'all' ? CASE_NAMES : CASE_NAMES.filter((n) => n === name);
	if (!names.length)
		throw new Error(
			`--id is <case>@<town>, or all@<town>:\n${CASE_NAMES.map((n) => `  ${n}: ${CASES[n].about}`).join('\n')}`
		);
	const [who, from, of, out] = [whole('who'), whole('from'), said.get('of'), said.get('out')];
	if (out && names.length > 1) throw new Error('--out is for one case');
	const by = revision();
	const one = (n: CaseName) => {
		const { id, trace, failures: all } = judge(n, town, from === undefined ? {} : { from });
		// Begun later, a trace has not the whole of the case to be judged by.
		const failures = from === undefined ? all : [];
		const verdict = from === undefined ? (failures.length ? 'FAILED' : 'ok') : 'not judged';
		if (names.length === 1 && !out)
			for (const line of linesOf(trace, { ...(who ? { who } : {}), ...(of ? { of } : {}) }))
				console.log(line);
		if (out) {
			mkdirSync(dirname(out), { recursive: true });
			const record = { ...by, command: `${COMMAND} ${args.join(' ')}`, id, failures, trace };
			writeFileSync(out, `${JSON.stringify(record)}\n`);
			console.log(`wrote ${out}`);
		}
		const { happened, senses, minds, choices, orders } = trace;
		console.log(
			`${verdict} ${id}: ticks ${trace.from} to ${trace.to}, ${happened.length} things, ${senses.length} senses, ${minds.length} minds, ${choices.length} choices, ${orders.length} orders, ${JSON.stringify(trace).length} bytes`
		);
		for (const f of failures) console.log(`  ${f}`);
		return failures.length;
	};
	if (names.map(one).some((n) => n > 0)) process.exitCode = 1;
	console.log(`${by.revision}${by.dirty ? ' and changes' : ''}, Node ${by.node}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
