/**
 * The commands of the search (#3506); ./optimize.md says what each is for.
 *
 *   npx tsx tools/invid/swarm/optimize.cli.ts smoke --dir test-results/swarm/smoke
 *   npx tsx tools/invid/swarm/optimize.cli.ts search --after test-results/swarm/smoke --dir test-results/swarm/first
 *   npx tsx tools/invid/swarm/optimize.cli.ts resume --dir test-results/swarm/first
 *   npx tsx tools/invid/swarm/optimize.cli.ts export --dir test-results/swarm/first --out candidate.json
 */
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { readInstincts } from '../../../src/core/earth/instincts';
import {
	estimate,
	finalists,
	PLAN,
	resume,
	search,
	SMOKE,
	type Evaluator,
	type Options
} from './optimize';
import {
	codeNow,
	compatible,
	identityOf,
	load,
	sha,
	tableOf,
	writeWhole,
	type Config,
	type State
} from './optimize.checkpoint';
import { earth } from './earth';
import { TOY } from './optimize.toy';

/** Who can play an encounter. */
const EVALUATORS: Readonly<Record<string, Evaluator>> = { toy: TOY, earth: earth() };

const FLAGS: Readonly<Record<string, readonly string[]>> = {
	smoke: ['dir', 'evaluator', 'seed', 'generations', 'vectors'],
	search: [
		'dir',
		'after',
		'seed',
		...['generations', 'vectors', 'towns', 'encounters', 'minutes', 'workers']
	],
	resume: ['dir'],
	export: ['dir', 'out', 'place']
};

const minutes = (ms: number) => `${(ms / 60_000).toFixed(1)} min`;

/** What `state` measured, and what `plan` would come to by it. */
function forecast(state: State, plan: Config): string {
	const e = estimate(state, plan);
	return [
		`measured: ${e.msEach.toFixed(1)} ms an encounter over ${state.spent.played}`,
		`the plan: ${e.each} encounters a generation, about ${minutes(e.msGeneration)}`,
		`its ${plan.encounters} encounters pay for ${e.affordable} of ${plan.generations} generations, its ${minutes(plan.wallMs)} for ${e.inWall} of those`
	].join('\n');
}

export async function main(
	[command = '', ...rest]: readonly string[],
	{ cancel, say = console.log }: { cancel?: AbortSignal; say?: (line: string) => void } = {}
): Promise<State> {
	const known = FLAGS[command];
	if (!known) throw new Error(`Say ${Object.keys(FLAGS).join(', ')}, not "${command}"`);
	const words = new Map<string, string>();
	for (let k = 0; k < rest.length; k += 2) {
		const name = rest[k]!.replace(/^--/, '');
		if (!rest[k]!.startsWith('--') || !known.includes(name))
			throw new Error(`${command} takes ${known.map((f) => `--${f}`).join(' ')}, not ${rest[k]}`);
		if (rest[k + 1] === undefined) throw new Error(`--${name} wants a value`);
		words.set(name, rest[k + 1]!);
	}
	const word = (name: string) => {
		const w = words.get(name);
		if (!w) throw new Error(`${command} wants --${name}`);
		return w;
	};
	const number = (name: string, or: number) => (words.has(name) ? Number(words.get(name)) : or);
	const evaluatorOf = (id: string) => {
		const e = Object.entries(EVALUATORS).find(([name, v]) => name === id || v.id === id)?.[1];
		if (!e) throw new Error(`No evaluator ${id}: there is ${Object.keys(EVALUATORS).join(', ')}`);
		return e;
	};
	const dir = word('dir');
	const options = (evaluator: Evaluator): Options => ({
		...{ dir, evaluator, made: codeNow(), log: say },
		...(cancel ? { cancel } : {})
	});

	if (command === 'smoke') {
		const config: Config = {
			...SMOKE,
			seed: number('seed', SMOKE.seed),
			generations: number('generations', SMOKE.generations),
			vectors: number('vectors', SMOKE.vectors)
		};
		const state = await search(config, options(evaluatorOf(words.get('evaluator') ?? 'toy')));
		if (state.spent.played) say(forecast(state, PLAN));
		return state;
	}
	if (command === 'search') {
		const smoke = load(word('after'));
		const o = options(evaluatorOf(smoke.identity.evaluator));
		// Timed by other code, it would say nothing about this search.
		compatible(smoke, identityOf(smoke.config, o.evaluator.id, o.made.code));
		if (smoke.stop?.why !== 'generations') throw new Error('That smoke run did not finish');
		const plan: Config = {
			...PLAN,
			seed: number('seed', PLAN.seed),
			generations: number('generations', PLAN.generations),
			vectors: number('vectors', PLAN.vectors),
			towns: number('towns', PLAN.towns),
			encounters: number('encounters', PLAN.encounters),
			wallMs: number('minutes', PLAN.wallMs / 60_000) * 60_000,
			workers: number('workers', PLAN.workers)
		};
		say(forecast(smoke, plan));
		return search(plan, o);
	}
	if (command === 'resume') return resume(options(evaluatorOf(load(dir).identity.evaluator)));

	const state = load(dir);
	compatible(state, identityOf(state.config, state.identity.evaluator, codeNow().code));
	const place = number('place', 1);
	const won = finalists(state)[place - 1];
	if (!won) throw new Error(`No vector is in place ${place} and better than the reference`);
	const name = `${state.identity.evaluator}-s${state.config.seed}-${won.key}`;
	const text = `${JSON.stringify(tableOf(won.vector, name), null, '\t')}\n`;
	const read = readInstincts(JSON.parse(text));
	if (!read.ok) throw new Error(read.why);
	writeWhole(word('out'), text);
	const { key, lineage, fitness } = won;
	const { revision, identity, config, history, stop } = state;
	const from = { revision, identity, config, generations: history.length, stop };
	// The hash is the `artifact` that `seedsOf` wants before it opens the final towns.
	say(JSON.stringify({ artifact: sha(text), place, key, lineage, fitness, from }));
	return state;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const asked = new AbortController();
	// The second one is the system's: it ends at once, and `resume` loses the jobs that were going.
	for (const sign of ['SIGINT', 'SIGTERM'] as const) process.once(sign, () => asked.abort());
	const state = await main(process.argv.slice(2), { cancel: asked.signal });
	if (state.stop?.why === 'failed') process.exitCode = 1;
	// An evaluator that was given up on may still be holding on.
	if (state.stop?.why === 'wall') process.exit();
}
