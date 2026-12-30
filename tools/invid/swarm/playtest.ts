/**
 * The Invid swarm playtest (#3511): the links that start each setting from one place,
 * and what the Scouts went by in one, written down. ./playtest.md has the instructions.
 *
 *   npx tsx tools/invid/swarm/playtest.ts --links
 *   npx tsx tools/invid/swarm/playtest.ts --scene lure --setting b --out test-results/lure-b.json
 *   npx tsx tools/invid/swarm/playtest.ts --link "?biome=earth&…" --seconds 20
 *
 * A capture builds the run the page builds from the same link and plays it with the hands
 * given here, without a screen. Nothing in the game writes one, or logs anything.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import type { InstinctTable } from '../../../src/core/earth/instincts';
import type { Scout } from '../../../src/core/earth/scout';
import { withSwarm, type OrderEvent, type ScoutTold } from '../../../src/core/earth/swarm';
import { pickSwarm, SWARM_TABLE, swarmPlan } from '../../../src/core/earth/swarmOption';
import {
	pickShotSwarm,
	SWARM_MOST,
	SWARM_SCENES,
	type SwarmScene
} from '../../../src/core/earth/swarmPose';
import { stepGuardian } from '../../../src/core/guardian/guardian';
import { gunAim } from '../../../src/core/guardian/view';
import { STEP_MS } from '../../../src/core/loop';
import { buildCityRules } from '../../../src/core/net/cityRules';
import { cityRulesData } from '../../../src/core/net/rules';
import { startRun } from '../../../src/core/net/start';
import * as onFoot from '../../../src/core/onfoot';
import { stepRun } from '../../../src/core/run';
import type { Beat } from './cases';
import { handsAt, revision } from './runner';
import { THROW } from './scenarios.sites';

export const SETTINGS = ['current', 'a', 'b', 'c'] as const;
export type Setting = (typeof SETTINGS)[number];
/** The most lines of either kind one capture holds, and the longest it plays (s). */
export const BOUNDS = { events: 2000, seconds: 120 } as const;

/** What the player does in a capture of each scene: by the tick alone, so it is the same in every setting. */
export const HANDS: Readonly<Record<SwarmScene, readonly Beat[]>> = {
	gap: [],
	// Idle briefly so Scouts feel the engine pulse, dismount to cut it, then jog away behind cover.
	escape: [
		{ from: 45, ticks: 1, press: ['exit'] },
		{ from: 60, ticks: 900, foot: { forward: 1 } }
	],
	// A canister thrown down the street, then off the other way: ./scenarios.sites `decoy`'s.
	lure: [
		{ from: 0, ticks: 20, foot: { tilt: THROW.pitch / 20 } },
		{ from: 30, ticks: 1, press: ['exit'] },
		{ from: 31, ticks: 30, hold: true },
		{ from: 65, ticks: 30, foot: { turn: Math.PI / 30 } },
		{ from: 95, ticks: 690, foot: { forward: 1 } }
	],
	soldier: []
};

/** One Scout, when what it goes by has changed or it has just made a choice. */
export interface CaptureEvent {
	readonly tick: number;
	readonly id: number;
	/** What its own senses have, the first there is. */
	readonly direct: string | null;
	/** The ids of the other Scouts it goes by the sight of: none but in B and C. */
	readonly local: readonly number[];
	/** What it is about. */
	readonly action: string | null;
	/** Whose word it is under. */
	readonly order: {
		readonly by: number;
		readonly role: string;
		readonly rank: number;
		readonly phase: string;
	} | null;
	/** What has its body, whatever it would rather. */
	readonly override: string | null;
	/** What it chose this tick, of how many, and each instinct's part in it. */
	readonly chose?: readonly {
		readonly over: string;
		readonly of: number;
		readonly does: string;
		readonly goal: number;
		readonly parts: Readonly<Record<string, number>>;
	}[];
	readonly x: number;
	readonly z: number;
}
/** One thing a leader said, and who took it in. */
export interface CaptureOrder {
	readonly tick: number;
	readonly said: OrderEvent['kind'];
	readonly by: number;
	readonly role: string;
	readonly rank: number;
	/** False in A and B: said to nobody. */
	readonly delivered: boolean;
	readonly received: readonly number[];
}
export interface Capture {
	readonly schema: 'invid-swarm-capture';
	readonly version: 1;
	readonly link: string;
	/** What the link asks for, and what was played: Current, and why, where the weights were refused. */
	readonly setting: Setting;
	readonly inForce: Setting;
	readonly why: string | null;
	/** The weights in force, by name and by checksum of their table as JSON. */
	readonly artifact: { readonly id: string; readonly sha256: string } | null;
	readonly seed: number;
	readonly hands: readonly Beat[];
	readonly start: readonly {
		readonly id: number;
		readonly role: string;
		readonly x: number;
		readonly z: number;
	}[];
	readonly ticks: number;
	readonly events: readonly CaptureEvent[];
	readonly orders: readonly CaptureOrder[];
	/** Lines past the bound, of both kinds. */
	readonly dropped: number;
	/** SHA-256 of the whole run as it ended. */
	readonly final: string;
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
// (Adding 0 makes a -0 a 0, as JSON would.)
const cm = (v: number) => Math.round(v * 100) / 100 + 0;
const roleOf = (s: Scout | undefined) => s?.kind ?? 'scout';

/** The page's words for `scene` with `scouts` Scouts in it, under `setting`. */
export function linkOf(scene: SwarmScene, setting: Setting, scouts = 5, town = 5): string {
	const led = scene === 'soldier' ? '&bigger=waves' : '';
	return `?biome=earth&intro=0&cityseed=${town}${led}&shotswarm=${scene}:${scouts}&swarm=${setting}`;
}

/** The words a capture plays as the page does. Any other could stage or change what this would not. */
const WORDS = [
	...['biome', 'intro', 'cityseed', 'at', 'wave', 'waves'],
	...['bigger', 'shotswarm', 'swarm', 'death', 'saddlegun']
];

/** What is wrong with `link` for a capture; null where nothing is. */
function unfit(link: string): string | null {
	const q = new URLSearchParams(link);
	// Not said back: a link may hold what unlocks a device.
	if ([...q.keys()].some((k) => !WORDS.includes(k)))
		return `it has a word that is none of ${WORDS.join(', ')}`;
	if (q.get('biome') !== 'earth') return 'it is not of Earth';
	if (!/^\d{1,9}$/.test(q.get('cityseed') ?? '')) return 'it has no cityseed to play again';
	if (!['chase', null].includes(q.get('at'))) return 'only at=chase';
	if (q.has('shotswarm') && !pickShotSwarm(link))
		return `shotswarm wants ${SWARM_SCENES.join(', ')}, and 1 to ${SWARM_MOST} Scouts`;
	return null;
}

/** `link` played for `seconds`, and what each Scout went by. `table` and `most` are for the tests. */
export function capture(
	link: string,
	seconds: number,
	options: {
		readonly hands?: readonly Beat[];
		readonly table?: unknown;
		readonly most?: number;
	} = {}
): Capture {
	const wrong = unfit(link);
	if (wrong) throw new Error(`Not a link to capture: ${wrong}`);
	if (!(seconds > 0 && seconds <= BOUNDS.seconds))
		throw new Error(`A capture is of up to ${BOUNDS.seconds} s`);
	const { table = SWARM_TABLE, most = BOUNDS.events } = options;
	const seed = Number(new URLSearchParams(link).get('cityseed'));
	const stage = pickShotSwarm(link);
	const hands = options.hands ?? (stage ? HANDS[stage.scene] : []);

	const code = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
	const data = cityRulesData(link, { seed, lowPower: false, arrival: false });
	const base = new URLSearchParams(link);
	base.set('swarm', 'current');
	const shipped = buildCityRules({ ...data, search: `?${base}` }, code);
	const plan = swarmPlan(link, table);
	// What was refused is Current: the same Scouts, still telling.
	const telling = { tells: true, orderLog: true } as const;
	const asked = plan && withSwarm(shipped, { ...plan, ...telling });
	const why = asked?.why ?? null;
	const on = !!asked && !why;
	const { rules } = on ? asked : withSwarm(shipped, { mind: 'shipped', ...telling });

	let run = startRun(rules, { from: 'deck', speed: 0, stages: stage ? [stage] : [] });
	const start = (run.scouts ?? []).map((s) => ({
		...{ id: s.id, role: roleOf(s) },
		...{ x: cm(s.position.x), z: cm(s.position.z) }
	}));
	const events: CaptureEvent[] = [];
	const orders: CaptureOrder[] = [];
	let dropped = 0;
	const put = <T>(list: T[], line: T) => void (list.length < most ? list.push(line) : dropped++);
	const was = new Map<number, string>();
	const ticks = Math.round((seconds * 1000) / STEP_MS);
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(run, handsAt(hands, t), rules);
		run = step.run;
		const who = new Map(run.scouts?.map((s) => [s.id, s]));
		for (const m of step.minds ?? []) {
			const line = eventOf(t + 1, m, who);
			const { direct, local, action, order, override } = line;
			const key = JSON.stringify([direct, local, action, order, override]);
			if (key === was.get(m.id) && !line.chose) continue;
			was.set(m.id, key);
			put(events, line);
		}
		for (const { kind, by, rank, muted, received } of step.orders ?? [])
			put(orders, {
				...{ tick: t + 1, said: kind, by, role: roleOf(who.get(by)), rank },
				...{ delivered: !muted, received: received.map((r) => r.id) }
			});
	}
	const setting = (pickSwarm(link)?.toLowerCase() ?? 'current') as Setting;
	const { id } = table as InstinctTable;
	return {
		...{ schema: 'invid-swarm-capture', version: 1, link },
		...{ setting, inForce: on ? setting : 'current', why },
		artifact: on ? { id, sha256: sha(JSON.stringify(table)) } : null,
		...{ seed, hands, start, ticks, events, orders, dropped, final: sha(JSON.stringify(run)) }
	};
}

function eventOf(tick: number, m: ScoutTold, who: ReadonlyMap<number, Scout>): CaptureEvent {
	const { x, z } = who.get(m.id)!.position;
	const chose = m.weighed.flatMap(({ over, of, best: [took] }) =>
		took ? [{ over, of, does: took.choice.does, goal: took.choice.goal, parts: took.parts }] : []
	);
	return {
		...{ tick, id: m.id, direct: m.stimulus, local: m.neighbors, action: m.intent },
		order: m.order && { ...m.order, role: roleOf(who.get(m.order.by)) },
		override: m.override,
		...(chose.length ? { chose } : {}),
		...{ x: cm(x), z: cm(z) }
	};
}

// ---- The command ----

function main(args: readonly string[]) {
	const said = new Map<string, string>();
	for (let k = 0; k < args.length; k++) {
		const name = args[k]!;
		if (name === '--links') said.set(name, '');
		else if (['--scene', '--setting', '--scouts', '--link', '--seconds', '--out'].includes(name)) {
			const value = args[++k];
			if (value === undefined) throw new Error(`${name} wants a value`);
			said.set(name, value);
		} else throw new Error(`What is ${name}?`);
	}
	const scene = (said.get('--scene') ?? 'gap') as SwarmScene;
	const setting = (said.get('--setting') ?? 'current') as Setting;
	const scouts = Number(said.get('--scouts') ?? 5);
	if (!SWARM_SCENES.includes(scene)) throw new Error(`--scene wants ${SWARM_SCENES.join(', ')}`);
	if (!SETTINGS.includes(setting)) throw new Error(`--setting wants ${SETTINGS.join(', ')}`);
	if (said.has('--links')) {
		for (const s of SWARM_SCENES) for (const to of SETTINGS) console.log(linkOf(s, to, scouts));
		return;
	}
	const link = said.get('--link') ?? linkOf(scene, setting, scouts);
	const got = { ...revision(), ...capture(link, Number(said.get('--seconds') ?? 20)) };
	const out = said.get('--out');
	if (out === undefined) {
		console.log(JSON.stringify(got));
		return;
	}
	mkdirSync(dirname(out), { recursive: true });
	writeFileSync(out, `${JSON.stringify(got, null, '\t')}\n`);
	console.log(
		`${out}: ${got.inForce}, ${got.events.length} changes, ${got.orders.length} orders, ${got.dropped} dropped`
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
