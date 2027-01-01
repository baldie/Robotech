/**
 * World evidence put into a real run by hand (#4052, ./colony.md): what happened, on what
 * tick, as data. Tools only. A script goes in as one more producer, so it meets the
 * ledger, the caps and the Invid's senses just as the game's own evidence does.
 *
 *   npx tsx tools/invid/swarm/colony.inject.ts --town 5 --scouts 5 --ticks 180
 *   npx tsx tools/invid/swarm/colony.inject.ts --scene dust
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PRODUCERS, withColony } from '../../../src/core/earth/colony';
import { CHANNELS, type Channel, type Fact } from '../../../src/core/earth/colony/evidence';
import { NO_FACTS, type Producer } from '../../../src/core/earth/colony/producers';
import type { Trials } from '../../../src/core/earth/colony/senses';
import { stepRun, type Run, type RunRules, type RunStep } from '../../../src/core/run';
import type { Beat, SwarmCase } from './cases';
import { evident, playScene, sceneOf, SCENES } from './colony.scenes';
import { beginRun, handsAt, make, revision, rulesFor } from './runner';

/** One thing that happens on ledger tick `tick`, the first being 1. */
export type Injected = Omit<Fact, 'source'> & { readonly tick: number };

/** What is wrong with `script`, each in words; none, and it can be played. */
export function faultsIn(script: readonly Injected[]): string[] {
	const whole = (n: number | undefined, least = 0) =>
		n === undefined || (Number.isSafeInteger(n) && n >= least);
	return script.flatMap((f, k) => {
		const says = (what: string) => [`${k} (${f.key}): ${what}`];
		if (typeof f.key !== 'string' || !f.key) return says('no key');
		if (f.tick === undefined || !whole(f.tick, 1)) return says('its tick is a whole number from 1');
		if (!whole(f.life) || !whole(f.delay)) return says('life and delay are whole ticks');
		if (![f.at?.x, f.at?.y, f.at?.z].every(Number.isFinite)) return says('it is nowhere');
		const ways = Object.entries(f.channels ?? {});
		if (!ways.length) return says('no way to sense it');
		return ways.flatMap(([c, p]) =>
			(CHANNELS as readonly string[]).includes(c) &&
			p.strength > 0 &&
			p.strength <= 1 &&
			p.reach > 0 &&
			Number.isFinite(p.reach)
				? []
				: says(`${c} is not right`)
		);
	});
}

/** `script` as a producer, every fact its own source, `script`. Throws if it cannot be played. */
export function scripted(script: readonly Injected[]): Producer {
	const wrong = faultsIn(script);
	if (wrong.length) throw new Error(wrong.join('; '));
	const byTick = new Map<number, Fact[]>();
	for (const { tick, ...fact } of script)
		byTick.set(tick, [...(byTick.get(tick) ?? []), { ...fact, source: 'script' }]);
	return ({ tick }) => byTick.get(tick) ?? NO_FACTS;
}

/** `rules` with the game's own evidence and `script`'s, and `trials` of their senses (#4058). */
export const injected = (
	rules: RunRules,
	script: readonly Injected[] = [],
	trials: Trials = {}
): RunRules =>
	withColony(rules, script.length ? [...PRODUCERS, scripted(script)] : PRODUCERS, trials);

/** `run` but for what this adds to it: what a run without it must be, to the last field. */
export function withoutColony(run: Run): Run {
	const out: { -readonly [K in keyof Run]: Run[K] } = { ...run };
	delete out.colony;
	if (out.scouts)
		out.scouts = out.scouts.map((s) => {
			const bare: { -readonly [K in keyof typeof s]: (typeof s)[K] } = { ...s };
			delete bare.senses;
			return bare;
		});
	return out;
}

/** `ticks` of `script`'s hands on from `run`, the first of them its tick `from`. */
export function playOn(
	run: Run,
	rules: RunRules,
	script: readonly Beat[],
	ticks: number,
	from = 0
): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = from; t < from + ticks; t++) {
		const step = stepRun(run, handsAt(script, t), rules);
		steps.push(step);
		run = step.run;
	}
	return steps;
}

/** The hand blaster fired `times` times, `every` ticks. */
export const shots = (times: number, every = 20): Beat[] =>
	Array.from({ length: times }, (_, k) => ({ from: k * every + 5, ticks: 1, press: ['shoot'] }));

/** How many times each kind of them had something each way, over `steps`. */
function waysBy(steps: readonly RunStep[]) {
	const out: Record<string, Partial<Record<Channel, number>>> = {};
	for (const { run } of steps)
		for (const { kind = 'scout', senses = [] } of run.scouts ?? [])
			for (const c of senses.flatMap((o) => o.by)) {
				const all = (out[kind] ??= {});
				all[c] = (all[c] ?? 0) + 1;
			}
	return out;
}

const COMMAND = 'npx tsx tools/invid/swarm/colony.inject.ts';

/** One line of what came of `steps`, and `command`, which plays them again. */
function report(command: string, steps: readonly RunStep[]) {
	const end = steps.at(-1)!.run;
	const seen = steps.flatMap(({ run }) => run.colony?.sealed ?? []);
	console.log(
		JSON.stringify({
			...revision(),
			command: `${COMMAND} ${command}`,
			ticks: end.colony?.tick,
			sealed: seen.map(({ id, key }) => `${id.join('.')} ${key}`),
			sensed: steps.reduce(
				(n, { run }) => n + run.scouts!.reduce((m, s) => m + (s.senses?.length ?? 0), 0),
				0
			),
			// How many each kind was told of, by the way it came.
			by: waysBy(steps),
			dropped: end.colony?.dropped,
			digest: createHash('sha256').update(JSON.stringify(end)).digest('hex')
		})
	);
}

function main(args: readonly string[]) {
	const known = ['town', 'rng', 'scouts', 'soldiers', 'ticks', 'script', 'shake', 'scene'];
	const said = new Map<string, string>();
	for (let k = 0; k < args.length; k += 2) {
		const name = args[k]!.replace(/^--/, '');
		const value = args[k + 1];
		if (!known.includes(name) || value === undefined) throw new Error(`What is ${args[k]}?`);
		said.set(name, value);
	}
	const whole = (name: string, or: number, least = 1) => {
		const n = Number(said.get(name) ?? or);
		if (!Number.isSafeInteger(n) || n < least)
			throw new Error(`--${name} wants a whole number from ${least}`);
		return n;
	};
	const asked = said.get('scene');
	if (asked !== undefined) {
		const name = SCENES.find((n) => n === asked);
		if (!name) throw new Error(`--scene is one of ${SCENES.join(', ')}`);
		if ([...said.keys()].some((k) => k !== 'scene' && k !== 'ticks'))
			throw new Error('A scene has its own town, Scouts and script: only --ticks goes with it');
		const scene = evident(sceneOf(name));
		const ticks = whole('ticks', scene.ticks);
		report(`--scene ${name} --ticks ${ticks}`, playScene(scene, ticks));
		return;
	}
	const [town, rng, scouts] = [whole('town', 5), whole('rng', 1), whole('scouts', 5)];
	const soldiers = whole('soldiers', 0, 0);
	const ticks = whole('ticks', 180);
	const shake = said.get('shake') ?? 'off';
	if (shake !== 'on' && shake !== 'off') throw new Error('--shake wants on or off');
	const file = said.get('script');
	const script = file ? (JSON.parse(readFileSync(file, 'utf8')) as Injected[]) : [];
	const c: SwarmCase = make({ scenario: 'stand', town, rng, scouts, soldiers });
	const rules = injected(rulesFor(c), script, { scoutShake: shake === 'on' });
	const steps = playOn(beginRun(c, rules), rules, shots(3), ticks);
	const more = [
		...(soldiers ? [`--soldiers ${soldiers}`] : []),
		...(shake === 'on' ? ['--shake on'] : []),
		...(file ? [`--script ${file}`] : [])
	];
	const words = `--town ${town} --rng ${rng} --scouts ${scouts} --ticks ${ticks}`;
	report([words, ...more].join(' '), steps);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	main(process.argv.slice(2));
