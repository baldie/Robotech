/**
 * The colony's arms side by side (#4065, ./colony.mode.md): one town, one start and one script
 * with nobody there (./v2/colony.md), played by each arm; and the links to watch it by.
 *
 *   npx tsx tools/invid/swarm/colony.play.ts --case development-01/seen/n5 --arms directed,reference,social-muted
 *   npx tsx tools/invid/swarm/colony.play.ts --links
 *   npx tsx tools/invid/swarm/colony.play.ts --key
 */
import { createHash } from 'node:crypto';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { COLONY_SCENES, type ColonyScene } from '../../../src/core/earth/colonyPose';
import { STEP_MS } from '../../../src/core/loop';
import type { Run, RunRules } from '../../../src/core/run';
import { BLIND, playsOf, SIDES } from '../../../src/render/invidPoses/blind';
import { ARM_NAMES, armMind, armRules, COLONY_ARMS, isArm, type ColonyArm } from './colony.arms';
import { seenAt } from './colony.seen';
import { seedsOf } from './protocol';
import { revision } from './runner';
import { caseNamed, townOf } from './v2/colony';
import { begin, stepColony, TICKS } from './v2/colony.scene';

const COMMAND = 'npx tsx tools/invid/swarm/colony.play.ts';

/** What one arm came to. */
export interface Played {
	readonly arm: ColonyArm;
	/** SHA-256 of every tick's Invid: where each stands, and all it has on its record. */
	readonly digest: string;
	/** Any sign of a player: the run counts for nothing. */
	readonly leaks: readonly string[];
	/** Things sensed, counted once for each Invid each tick; choices about them, and those the others made. */
	readonly told: number;
	readonly chose: number;
	readonly social: number;
	/** What they settled on, how often. */
	readonly acts: Readonly<Record<string, number>>;
}

/** The arm's rules with each choice told, which changes none. */
function telling(rules: RunRules): RunRules {
	const { curious } = rules.scouts!.colony ?? {};
	if (!curious) return rules;
	return {
		...rules,
		scouts: {
			...rules.scouts!,
			colony: { ...rules.scouts!.colony!, curious: { ...curious, tells: true } }
		}
	};
}

export function playArm(id: string, arm: ColonyArm, seconds: number): Played {
	const mind = armMind(arm);
	// `seen` is a quiet town but for what ./colony.seen puts in it.
	const seen = id.includes('/seen/');
	const c = { ...caseNamed(id.replace('/seen/', '/quiet/')), mind };
	const { alone, run: first } = begin(c, telling(armRules(townOf(c), arm)));
	const ticks = Math.min(TICKS, Math.round((seconds * 1000) / STEP_MS));
	const hash = createHash('sha256');
	const leaks = new Set<string>();
	const acts: Record<string, number> = {};
	let [told, chose, social] = [0, 0, 0];
	let run: Run = first;
	for (let t = 0; t < ticks; t++) {
		if (seen) run = seenAt(run, alone.rules, t)?.run ?? run;
		const { step, leaks: found } = stepColony(c, run, alone, t);
		run = step.run;
		found.forEach((l) => leaks.add(l));
		for (const s of run.scouts!) told += s.senses?.length ?? 0;
		for (const m of step.curious ?? []) {
			if (!m.chose) continue;
			chose++;
			acts[m.chose] = (acts[m.chose] ?? 0) + 1;
			if (m.by === 'social') social++;
		}
		hash.update(JSON.stringify(run.scouts));
	}
	return { arm, digest: hash.digest('hex'), leaks: [...leaks], told, chose, social, acts };
}

/** The first development town: none that is kept back is ever opened here. */
const usual = () => seedsOf('development', { purpose: 'course' }).get('development-01')!;
const linkTo = (town: number, words: string) => `?biome=earth&intro=0&cityseed=${town}${words}`;
const watching = (town: number, what: string, more = '') =>
	linkTo(town, `&scout=off&invidpose=${what}&poseview=street${more}`);

/** To play it, to watch it with nobody there, and the blind pairs. Put each after the game's address. */
export const links = (town = usual()): readonly string[] => [
	linkTo(town, ''),
	linkTo(town, '&colony=reference'),
	...['', '&colony=reference'].map((more) => watching(town, 'replay:observe:seen:5', more)),
	watching(town, 'replay:observe:quiet:5', '&colony=reference'),
	...BLIND.flatMap((script) =>
		SIDES.map((side) => watching(town, `replay:blind:${script}:${side}`))
	)
];

/** Short play link for one of the six colony comparison scenes (#4070), on town 5 by default. */
export const playLinkOf = (scene: ColonyScene, colony: boolean, scouts = 5, town = 5): string => {
	const led = scene === 'soldier' ? '&bigger=waves' : '';
	const mode = colony ? '&colony=reference' : '';
	return `?biome=earth&intro=0&cityseed=${town}${led}&shotcolony=${scene}:${scouts}${mode}`;
};

/** All six short play comparison pairs (Directed C default vs `?colony=reference`). */
export const playLinks = (town = 5, scouts = 5): readonly string[] =>
	COLONY_SCENES.flatMap((scene) => [
		playLinkOf(scene, false, scouts, town),
		playLinkOf(scene, true, scouts, town)
	]);

/** What each blind link plays: for after both sides have been watched. */
export const key = (town = usual()): readonly string[] =>
	BLIND.flatMap((script) =>
		SIDES.map((side) => `${script} ${side} ${playsOf(town, script, side)}`)
	);

function main(args: readonly string[]) {
	const said = new Map<string, string>();
	const flags = new Set<string>();
	for (let k = 0; k < args.length; k++) {
		const name = args[k]!;
		if (['--links', '--play-links', '--key', '--twice'].includes(name)) flags.add(name);
		else if (!['--case', '--arms', '--seconds', '--town'].includes(name))
			throw new Error(`What is ${name}?`);
		else if (args[k + 1] === undefined) throw new Error(`${name} wants a value`);
		else said.set(name, args[++k]!);
	}
	const number = (name: string, or: number | undefined) => {
		const n = said.has(name) ? Number(said.get(name)) : or;
		if (n !== undefined && !(Number.isSafeInteger(n) && n > 0))
			throw new Error(`${name} wants a whole number`);
		return n;
	};
	const town = number('--town', undefined);
	if (flags.has('--play-links')) {
		for (const line of playLinks(town)) console.log(line);
		return;
	}
	if (flags.has('--links') || flags.has('--key')) {
		for (const line of flags.has('--links') ? links(town) : key(town)) console.log(line);
		return;
	}
	const id = said.get('--case') ?? 'development-01/seen/n5';
	const seconds = number('--seconds', 300)!;
	const arms = (said.get('--arms') ?? 'directed,reference').split(',');
	const by = revision();
	for (const arm of arms) {
		if (!isArm(arm)) throw new Error(`No arm called ${arm}: ${ARM_NAMES.join(', ')}`);
		const played = playArm(id, arm, seconds);
		if (flags.has('--twice') && playArm(id, arm, seconds).digest !== played.digest)
			throw new Error(`${id} ${arm}: played again, it went another way`);
		const replay = `${COMMAND} --case ${id} --arms ${arm} --seconds ${seconds}`;
		console.log(JSON.stringify({ id, ...by, replay, about: COLONY_ARMS[arm].about, ...played }));
		if (played.leaks.length) process.exitCode = 1;
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
