/**
 * Orders in the real Earth town (#4060, ./colony.signals.md): a Soldier that has heard
 * somebody down the street, one of each kind to send, and nobody there. What each shows of the
 * order, tick by tick, off its own record: the times ../../../src/render/city/regard and a
 * Scout's own poses (#4061) go by. Tools only.
 *
 *   npx tsx tools/invid/swarm/colony.signals.ts --scene delivered
 */
import { pathToFileURL } from 'node:url';
import { withColony } from '../../../src/core/earth/colony';
import { withCuriosity } from '../../../src/core/earth/colony/attend';
import { expressionOf, type Mood } from '../../../src/core/earth/colony/expression';
import {
	followSignal,
	type Following,
	type SignalKind
} from '../../../src/core/earth/colony/signals';
import { enforcerAt } from '../../../src/core/earth/enforcer';
import { give, type Order, RANK } from '../../../src/core/earth/invidOrders';
import { ROYAL, royalAt } from '../../../src/core/earth/royal';
import { scoutAt, type Scout } from '../../../src/core/earth/scout';
import { callerOf, soldierAt } from '../../../src/core/earth/soldier';
import { withSwarm } from '../../../src/core/earth/swarm';
import { trooperAt } from '../../../src/core/earth/trooper';
import { STEP_MS } from '../../../src/core/loop';
import { startRun } from '../../../src/core/net/start';
import { applyHit, stepRun, type Run, type RunRules, type RunStep } from '../../../src/core/run';
import { EAST, smoke, STREET } from './colony.curious';
import { scripted, type Injected } from './colony.inject';
import { revision, rulesFor } from './runner';
import { HANDS, PLACEHOLDERS } from './v2/colony.scene';
import { unobserved, withoutPilot } from './v2/unobserved';

/** Who is in every scene, by id. */
export const WHO = { scout: 1, far: 2, trooper: 3, enforcer: 4, soldier: 5, royal: 6 } as const;
/** Where the Soldier heard somebody: well down the street. */
export const PLACE = { x: STREET.x + 45, y: 0, z: 0 } as const;
/** Where a Royal sends them instead: up it. */
export const ELSEWHERE = { x: STREET.x - 60, y: 0, z: 0 } as const;

export interface SignalScene {
	readonly about: string;
	readonly ticks: number;
	/** The Soldier has heard somebody at `PLACE`. */
	readonly heard?: true;
	/** Everybody is there and it does all it does, but its orders reach nobody. */
	readonly muted?: true;
	readonly script?: readonly Injected[];
	readonly before?: (run: Run, t: number, rules: RunRules) => Run;
}

const kill = (at: number) => (run: Run, t: number, rules: RunRules) => {
	if (t !== at) return run;
	const victim = { kind: 'scout', id: WHO.soldier } as const;
	return applyHit(run, { victim, damage: 99, source: { ...PLACE, y: 1 } }, rules).run;
};
/** What a Royal over them all would say, said once at tick `t`. */
const overruled = (at: number) => (run: Run, t: number) => {
	if (t !== at) return run;
	const boss = run.scouts!.find((s) => s.id === WHO.royal)!;
	const order: Order = { by: boss.id, rank: RANK.royalCommand, at: ELSEWHERE, leave: [] };
	return { ...run, scouts: give(run.scouts!, callerOf(boss), order) };
};

/** Its arm is up 1.1 s from tick 1, so the order goes on tick 67 or so. */
export const SCENES = {
	delivered: {
		...{ about: 'a Soldier calls, points and sends them', heard: true, ticks: 240 }
	},
	muted: {
		about: 'the same Soldier does just the same, and its orders reach nobody',
		...{ heard: true, muted: true, ticks: 240 }
	},
	'mid-call': {
		about: 'shot with its arm up, before it has said where',
		...{ heard: true, ticks: 240, before: kill(40) }
	},
	'after-order': {
		about: 'shot once they are on their way',
		...{ heard: true, ticks: 300, before: kill(110) }
	},
	overruled: {
		about: 'a Royal sends them elsewhere with the Soldier’s arm still up',
		...{ heard: true, ticks: 300, before: overruled(40) }
	},
	seen: {
		about: 'smoke in the street, in plain view of them all',
		...{ ticks: 90, script: [smoke(2, 0, 85)] }
	},
	hidden: {
		about: 'the same smoke, as far off, where none of them has a line to it',
		...{ ticks: 90, script: [smoke(2, 0, 85, { at: { x: STREET.x, y: 1, z: 30 } })] }
	}
} as const satisfies Readonly<Record<string, SignalScene>>;
export type SignalSceneName = keyof typeof SCENES;

export function beginSignals(scene: SignalScene, town = 5) {
	const base = rulesFor({ town, rng: 1, words: '', death: false, soldiers: 1 });
	const minded = withSwarm(base, {
		...{ mind: 'B', tells: true, orderLog: true },
		...(scene.muted ? { orders: 'muted' as const } : {})
	});
	if (minded.why) throw new Error(minded.why);
	const { rules: alone } = unobserved(minded.rules, PLACEHOLDERS[0]);
	const { rules, why } = withCuriosity(withColony(alone, [scripted(scene.script ?? [])]), {
		tells: true
	});
	if (why) throw new Error(why);
	const { world } = rules.scouts!;
	const at = (d: number, z = 0) => ({ x: STREET.x + d, z });
	const digger = trooperAt(world, at(-34, -5), EAST, WHO.trooper);
	const chief = soldierAt(world, at(-20, 3), EAST, WHO.soldier);
	const scouts: Scout[] = [
		scoutAt(world, at(-30), EAST, WHO.scout),
		scoutAt(world, at(-40, 5), EAST, WHO.far),
		{ ...digger, trooper: { ...digger.trooper!, phase: 'up', sunk: 0, sunkBefore: 0 } },
		enforcerAt(world, at(-52), EAST, WHO.enforcer),
		scene.heard ? { ...chief, alert: { ...chief.alert, state: 'heard', at: PLACE } } : chief,
		royalAt(world, at(-62, 4), EAST, WHO.royal, ROYAL.high.watches)
	];
	const made = startRun(minded.rules, { from: 'deck', speed: 0, stages: [] });
	return { rules, run: { ...withoutPilot(made, PLACEHOLDERS[0]), scouts } as Run };
}

export function playSignals(scene: SignalScene, town = 5): RunStep[] {
	const { rules, run: first } = beginSignals(scene, town);
	const steps: RunStep[] = [];
	let run = first;
	for (let t = 0; t < scene.ticks; t++) {
		const step = stepRun(scene.before?.(run, t, rules) ?? run, HANDS, rules);
		steps.push(step);
		run = step.run;
	}
	return steps;
}

/** One thing an Invid shows, from when to when: what a pose is timed by. */
export interface Shown {
	readonly id: number;
	readonly kind: string;
	readonly shows: SignalKind | Mood;
	/** Whose order it is. */
	readonly by?: number;
	/** The first tick of it, and the last. */
	readonly from: number;
	readonly to: number;
	/** The way to what it is about as it began (radians on the map); none where there is no such thing. */
	readonly bearing?: number;
	/** The first tick its body faced that way, as core turned it: a head has to be there sooner. */
	readonly faced?: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What everybody showed over `steps`, in the order each began. `quiet` is left out. */
export function shownOf(steps: readonly RunStep[]): Shown[] {
	const out: Shown[] = [];
	const open = new Map<number, { -readonly [K in keyof Shown]: Shown[K] }>();
	const following = new Map<number, Following | null>();
	steps.forEach(({ run }, tick) => {
		for (const s of run.scouts ?? []) {
			const signal = followSignal(following.get(s.id) ?? null, s, STEP_MS);
			following.set(s.id, signal);
			const mood = signal ? null : expressionOf(s, run.colony!.tick);
			const shows = signal?.does ?? (mood?.mood === 'quiet' ? undefined : mood?.mood);
			const at = signal?.at;
			const bearing = at ? Math.atan2(at.x - s.position.x, at.z - s.position.z) : mood?.bearing;
			let now = open.get(s.id);
			if (now && (now.shows !== shows || now.by !== signal?.by)) {
				open.delete(s.id);
				now = undefined;
			}
			if (!shows) continue;
			if (!now) {
				now = {
					...{ id: s.id, kind: s.kind ?? 'scout', shows, from: tick, to: tick },
					...(signal ? { by: signal.by } : {}),
					...(bearing === undefined ? {} : { bearing })
				};
				open.set(s.id, now);
				out.push(now);
			}
			now.to = tick;
			if (now.faced === undefined && bearing !== undefined)
				if (Math.abs(wrap(bearing - s.heading)) < 0.3) now.faced = tick;
		}
	});
	return out;
}

function main(args: readonly string[]) {
	const said = new Map<string, string>();
	for (let k = 0; k < args.length; k += 2) {
		const name = args[k]!.replace(/^--/, '');
		const value = args[k + 1];
		if (!['scene', 'town'].includes(name) || value === undefined)
			throw new Error(`What is ${args[k]}?`);
		said.set(name, value);
	}
	const name = said.get('scene') ?? 'delivered';
	if (!Object.hasOwn(SCENES, name)) throw new Error(`Scenes: ${Object.keys(SCENES).join(', ')}`);
	const scene: SignalScene = SCENES[name as SignalSceneName];
	const town = Number(said.get('town') ?? 5);
	const command = `npx tsx tools/invid/swarm/colony.signals.ts ${args.join(' ')}`.trim();
	const shown = shownOf(playSignals(scene, town));
	console.log(JSON.stringify({ ...revision(), command, about: scene.about, shown }, null, '\t'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	main(process.argv.slice(2));
