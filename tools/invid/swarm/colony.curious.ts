/**
 * Curiosity in the real Earth town (#4059, ./colony.curiosity.md): a few Invid with nobody
 * about, what happens near them as data, and what they make of it and do. Tools only.
 *
 *   npx tsx tools/invid/swarm/colony.curious.ts --scene smoke
 */
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { withColony } from '../../../src/core/earth/colony';
import { withCuriosity } from '../../../src/core/earth/colony/attend';
import { ACTS, type Act } from '../../../src/core/earth/colony/attention';
import { CURIOUS_REFERENCE, type Curious } from '../../../src/core/earth/colony/curiosity';
import { call } from '../../../src/core/earth/invidOrders';
import type { Spot } from '../../../src/core/earth/openGround';
import { scoutAt, type Scout } from '../../../src/core/earth/scout';
import { callerOf, soldierAt } from '../../../src/core/earth/soldier';
import { withSwarm } from '../../../src/core/earth/swarm';
import { startRun } from '../../../src/core/net/start';
import { applyHit, stepRun, type Run, type RunRules, type RunStep } from '../../../src/core/run';
import { scripted, type Injected } from './colony.inject';
import { revision, rulesFor } from './runner';
import { HANDS, PLACEHOLDERS } from './v2/colony.scene';
import { unobserved, withoutPilot, type Placeholder } from './v2/unobserved';

/** The middle of the main street's west half, clear for a good way round, in every town. */
export const STREET: Spot = { x: -120, z: 0 };

const down = (d: number, side = 0) => ({ x: STREET.x + d, y: 1, z: side });
/** Something to see at `d` down the street from there, from tick `tick`, for `life` ticks. */
export const smoke = (
	tick: number,
	d: number,
	life = 0,
	more: Partial<Injected> = {}
): Injected => ({
	...{ tick, key: `at${d}`, at: down(d), life },
	channels: { sight: { strength: 0.9, reach: 120 } },
	...more
});

export interface CuriousScene {
	/** What it is there to show. */
	readonly about: string;
	readonly script: readonly Injected[];
	readonly ticks: number;
	/** Scouts, by how far down the street from `STREET` each stands and which way it looks (radians; `EAST` is down it). */
	readonly scouts: readonly {
		readonly d: number;
		readonly side?: number;
		readonly heading: number;
	}[];
	/** A Soldier a little down the street from the first, so one that looks to it still has the street in view. Last of them. */
	readonly soldier?: true;
	/** What happens to the run just before tick `t`, from 0. */
	readonly before?: (run: Run, t: number, rules: RunRules) => Run;
}
export const EAST = Math.PI / 2;
const ONE = [{ d: -30, heading: EAST }];
const BANGS = 200;

/** `s` where the scene began it, with all it is used to. */
const stoodBack = (s: Scout, rules: RunRules): Scout => ({
	...scoutAt(rules.scouts!.world, { x: STREET.x - 30, z: 0 }, EAST, s.id),
	...(s.attention ? { attention: s.attention } : {})
});

export const SCENES = {
	smoke: {
		about: 'smoke that hangs: a look, a walk over, a look round, and back to its rounds',
		...{ scouts: ONE, ticks: 1000, script: [smoke(5, 0, 1100)] }
	},
	repeat: {
		about: 'the same flash again and again, then one elsewhere, then the first after a long quiet',
		scouts: ONE,
		ticks: 4200,
		script: [
			...[0, 1, 2, 3, 4].map((k) => smoke(5 + k * BANGS, 0, 0, { key: `b${k}` })),
			smoke(1100, -15, 0, { key: 'else', at: { x: STREET.x - 15, y: 1, z: 12 } }),
			smoke(4000, 0, 0, { key: 'again' })
		],
		// It has walked off by then: back where it stood, for the same thing to be seen again.
		before: (run, t, rules) =>
			t === 1095 || t === 3995
				? { ...run, scouts: run.scouts!.map((s) => stoodBack(s, rules)) }
				: run
	},
	two: {
		about: 'something faint, and then something stronger another way',
		scouts: ONE,
		ticks: 400,
		script: [
			smoke(5, 0, 300, { channels: { sight: { strength: 0.35, reach: 120 } } }),
			smoke(40, -20, 300, { at: { x: STREET.x - 14, y: 1, z: 9 } })
		]
	},
	danger: {
		about: 'shot from behind on its way over to look',
		...{ scouts: ONE, ticks: 500, script: [smoke(5, 0, 480)] },
		before: (run, t, rules) =>
			t === 150
				? applyHit(
						run,
						{
							victim: { kind: 'scout', id: 1 },
							damage: 0.1,
							source: down(-80),
							shooter: down(-80)
						},
						rules
					).run
				: run
	},
	order: {
		about: 'called by a Soldier as it happens, and the Soldier shot',
		...{ scouts: ONE, soldier: true, ticks: 900, script: [smoke(20, 0, 850)] },
		before: (run, t, rules) => {
			if (t === 10) return { ...run, scouts: call(run.scouts!, callerOf(run.scouts!.at(-1)!)) };
			if (t !== 60) return run;
			const victim = { kind: 'scout', id: run.scouts!.at(-1)!.id } as const;
			return applyHit(run, { victim, damage: 99, source: down(0) }, rules).run;
		}
	},
	pair: {
		about: 'one that sees it, and one beside it that looks the other way',
		scouts: [...ONE, { d: -36, side: 5, heading: -EAST }],
		...{ ticks: 500, script: [smoke(5, 0, 480)] }
	},
	noise: {
		about: 'a noise, which a Soldier hears and no Scout does',
		...{ scouts: ONE, soldier: true, ticks: 200 },
		script: [
			smoke(100, 0, 0, {
				at: { x: STREET.x - 40, y: 1, z: 60 },
				channels: { sound: { strength: 0.9, reach: 150 } }
			})
		]
	}
} as const satisfies Readonly<Record<string, CuriousScene>>;
export type SceneName = keyof typeof SCENES;

export interface Asked {
	readonly town?: number;
	/** Absent: the evidence alone, and nobody does anything about it. */
	readonly table?: unknown;
	/** Nothing they see of each other counts, in any of their choices (./README.md, mind `A`). */
	readonly mute?: boolean;
	readonly placeholder?: Placeholder;
}

/** `scene` in town `town`, ready for its first step. */
export function beginScene(scene: CuriousScene, asked: Asked = { table: CURIOUS_REFERENCE }) {
	const { town = 5, table, mute = false, placeholder = PLACEHOLDERS[0] } = asked;
	const base = rulesFor({ town, rng: 1, words: '', death: false, soldiers: scene.soldier ? 1 : 0 });
	const minded = withSwarm(base, { mind: mute ? 'A' : 'B', tells: true });
	if (minded.why) throw new Error(minded.why);
	const { rules: alone } = unobserved(minded.rules, placeholder);
	const evident = withColony(alone, [scripted(scene.script)]);
	const { rules, why } =
		table === undefined
			? { rules: evident, why: null }
			: withCuriosity(evident, { table, tells: true });
	if (why) throw new Error(why);
	const { world } = rules.scouts!;
	const spot = (d: number, side = 0) => ({ x: STREET.x + d, z: side });
	const scouts = scene.scouts.map(({ d, side, heading }, k) =>
		scoutAt(world, spot(d, side), heading, k + 1)
	);
	if (scene.soldier) scouts.push(soldierAt(world, spot(-22, 3), EAST, scouts.length + 1));
	const made = startRun(minded.rules, { from: 'deck', speed: 0, stages: [] });
	return { rules, run: { ...withoutPilot(made, placeholder), scouts } as Run };
}

/** Ticks `from` to `to` of `scene`, on from `run`. */
export function playOn(scene: CuriousScene, run: Run, rules: RunRules, from: number, to: number) {
	const steps: RunStep[] = [];
	for (let t = from; t < to; t++) {
		const step = stepRun(scene.before?.(run, t, rules) ?? run, HANDS, rules);
		steps.push(step);
		run = step.run;
	}
	return steps;
}
export function playScene(scene: CuriousScene, asked?: Asked): RunStep[] {
	const { rules, run } = beginScene(scene, asked);
	return playOn(scene, run, rules, 0, scene.ticks);
}

export interface Tally {
	/** Choices come to, and the things it could have done at them. */
	readonly asked: number;
	readonly feasible: number;
	readonly chose: Readonly<Record<Act, number>>;
	/** Ticks its body did what it was about, and ticks something else had it. */
	readonly executed: number;
	readonly held: Readonly<Record<string, number>>;
	readonly social: number;
	readonly ended: Readonly<Record<string, number>>;
}
/** What Invid `id` came to over `steps`. */
export function tallyOf(steps: readonly RunStep[], id: number): Tally {
	const chose = Object.fromEntries(ACTS.map((a) => [a, 0])) as Record<Act, number>;
	const [held, ended]: Record<string, number>[] = [{}, {}];
	let [asked, feasible, executed, social] = [0, 0, 0, 0];
	for (const { curious = [] } of steps) {
		const t = curious.find((o) => o.id === id);
		if (!t) continue;
		if (t.chose) {
			asked++;
			chose[t.chose]++;
			feasible += t.options?.filter((o) => o.feasible).length ?? 0;
			if (t.by === 'social') social++;
		}
		if (t.executed) executed++;
		if (t.focus && t.hold) held![t.hold] = (held![t.hold] ?? 0) + 1;
		if (t.ended) ended![t.ended] = (ended![t.ended] ?? 0) + 1;
	}
	return { asked, feasible, chose, executed, held: held!, social, ended: ended! };
}

/** `CURIOUS_REFERENCE` with other `weights`, called `id`. */
export const tableOf = (id: string, weights: Partial<Curious>) => ({
	...CURIOUS_REFERENCE,
	id,
	weights: { ...CURIOUS_REFERENCE.weights, ...weights }
});

function main(args: readonly string[]) {
	const said = new Map<string, string>();
	for (let k = 0; k < args.length; k += 2) {
		const name = args[k]!.replace(/^--/, '');
		const value = args[k + 1];
		if (!['scene', 'town', 'weights', 'mute'].includes(name) || value === undefined)
			throw new Error(`What is ${args[k]}?`);
		said.set(name, value);
	}
	const name = said.get('scene') ?? 'smoke';
	if (!(name in SCENES)) throw new Error(`Scenes: ${Object.keys(SCENES).join(', ')}`);
	const scene: CuriousScene = SCENES[name as SceneName];
	const weights = JSON.parse(said.get('weights') ?? '{}') as Partial<Curious>;
	const mute = said.get('mute') === 'on';
	const town = Number(said.get('town') ?? 5);
	const steps = playScene(scene, { town, mute, table: tableOf('asked', weights) });
	const end = steps.at(-1)!.run;
	console.log(
		JSON.stringify(
			{
				...revision(),
				command: `npx tsx tools/invid/swarm/colony.curious.ts ${args.join(' ')}`,
				...{ scene: name, about: scene.about, town },
				invid: end.scouts!.map((s) => ({
					...{ id: s.id, kind: s.kind ?? 'scout', walked: Math.round(s.walked * 10) / 10 },
					...tallyOf(steps, s.id)
				})),
				digest: createHash('sha256').update(JSON.stringify(end)).digest('hex')
			},
			null,
			'\t'
		)
	);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	main(process.argv.slice(2));
