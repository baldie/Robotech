// The colony in the pose viewer (#4065, ./README.md), by the game's own setting
// (core/earth/colonyOption) and drawn as a page of the game is told of it. Two kinds:
//
//   replay:observe:<script>[:<n>[:<id>]]   five minutes with nobody there, by the page's own words
//   replay:blind:<script>:<x|y>            one start, the same both sides; ./blind has which is which
//
// The town with nobody in it, its scripts and its starts are the ones the tools measure
// (tools/invid/swarm/v2/colony.scene), so what is watched here is what is counted there. No
// post stands where a thing happens: only the Invid say that it did.
import { shapesOf } from '../../core/earth/arrivals';
import { expressionOf } from '../../core/earth/colony/expression';
import { shown } from '../../core/earth/colony/shown';
import { withReference } from '../../core/earth/colonyOption';
import { SCOUT, scoutAt, scoutUp, type Scout } from '../../core/earth/scout';
import { soldierAt } from '../../core/earth/soldier';
import { STEP_MS } from '../../core/loop';
import { startRun } from '../../core/net/start';
import { applyHit, stepRun, type Run, type RunRules } from '../../core/run';
import {
	begin,
	HANDS,
	PLACEHOLDERS,
	scriptAt,
	stepColony,
	TICKS,
	type ColonyCase
} from '../../../tools/invid/swarm/v2/colony.scene';
import { blastSeen, mineAt, SEEN_AT, seenAt } from '../../../tools/invid/swarm/colony.seen';
import { SCRIPTS, type ScriptName } from '../../../tools/invid/swarm/v2/disturb';
import { unobserved, withoutPilot } from '../../../tools/invid/swarm/v2/unobserved';
import { roomIn } from '../city/scoutMien';
import { BLIND, playsOf, SIDES, type BlindScript, type Side } from './blind';
import type { PoseMind, PoseMoment, PoseTape } from './poseTape';

/** As many as a wave of the game ever has. */
const MOST = 16;
const USUAL = 5;
/** A blind one with nobody in it opens this long before the thing happens, and goes on this long (ticks). */
const BLIND_LEAD = 60;
const BLIND_TICKS = 25 * 60;
/** The tick one of them is brought down in the two on the street, and how long those are. A Soldier's Scouts are on their way by then. */
const FALLS = { order: 110, fall: 45 } as const;
const STREET_TICKS = 480;

export type ColonyShow =
	| {
			readonly kind: 'observe';
			/** One of ./v2/disturb's, or `seen`: blasts in sight of them (./colony.seen). */
			readonly script: ScriptName | 'seen';
			readonly scouts: number;
			/** Null: whoever there is something for to see. */
			readonly follow: number | null;
	  }
	| { readonly kind: 'blind'; readonly script: BlindScript; readonly side: Side };

/** What the viewer's list offers of them. */
export const COLONY_REPLAYS: readonly string[] = [
	...['quiet', 'seen'].map((script) => `replay:observe:${script}:${USUAL}`),
	...BLIND.flatMap((script) => SIDES.map((side) => `replay:blind:${script}:${side}`))
];

const whole = (word: string | undefined, usual: number, most: number): number | null => {
	const n = word === undefined ? usual : /^\d{1,2}$/.test(word) ? Number(word) : 0;
	return n >= 1 && n <= most ? n : null;
};

/** What `what` asks to see; null where it is none of these. */
export function colonyShow(what: string): ColonyShow | null {
	const [replay, kind, script = '', ...args] = what.split(':');
	if (replay !== 'replay') return null;
	if (kind === 'observe') {
		const scouts = whole(args[0], USUAL, MOST);
		const follow = scouts && whole(args[1], 1, scouts);
		const known = script === 'seen' || Object.hasOwn(SCRIPTS, script);
		if (!known || !scouts || !follow || args.length > 2) return null;
		return {
			...{ kind, script: script as ScriptName | 'seen', scouts },
			follow: args[1] === undefined ? null : follow
		};
	}
	const side = SIDES.find((s) => s === args[0]);
	const about = BLIND.find((s) => s === script);
	return kind === 'blind' && about && side && args.length === 1
		? { kind, script: about, side }
		: null;
}

const caseOf = (seed: number, script: ScriptName, scouts: number): ColonyCase => ({
	...{ id: `town ${seed}/${script}/n${scouts}`, town: seed, rng: 1, scouts, script },
	...{ mind: 'B', ticks: TICKS, placeholder: PLACEHOLDERS[0] }
});

/** A run to watch, from its first moment. */
interface Watched {
	readonly rules: RunRules;
	readonly run: Run;
	readonly ticks: number;
	/** The run a tick on, `t` from 0. */
	step(run: Run, t: number): Run;
	/** Whom the eye keeps to, once `t` ticks are played; null for all of them. */
	follow(): number | null;
}

/** By `./colony.seen`'s script the eye goes to whoever each blast is in sight of, unless it is told whom to keep to. */
function observed(
	{ script, scouts, follow }: ColonyShow & { kind: 'observe' },
	seed: number,
	base: RunRules
): Watched {
	const c = caseOf(seed, script === 'seen' ? 'quiet' : script, scouts);
	const { alone, run } = begin(c, base);
	let on = follow ?? 1;
	const step = (now: Run, t: number) => {
		const seen = script === 'seen' ? seenAt(now, alone.rules, t) : null;
		if (seen && follow === null) on = seen.by;
		return stepColony(c, seen?.run ?? now, alone, t).step.run;
	};
	return { rules: alone.rules, run, ticks: TICKS, step, follow: () => on };
}

/** One start for both sides: Directed plays up to it, and one of the two goes on from there. */
function blindTown(
	script: 'blast' | 'cell',
	seed: number,
	base: RunRules,
	colony: boolean
): Watched {
	const c = caseOf(seed, script === 'cell' ? 'cell' : 'quiet', USUAL);
	const { alone, run: first } = begin(c, base);
	const at = script === 'cell' ? SCRIPTS.cell[0].at : SEEN_AT[0];
	const from = Math.round((at * 1000) / STEP_MS) - BLIND_LEAD;
	let run = first;
	for (let t = 0; t < from; t++) run = stepColony(c, run, alone, t).step.run;
	/** Whoever is nearest where a cell will crack is the one to watch. */
	const nearest = () => {
		const { where } = scriptAt(c, run, alone.rules, from + BLIND_LEAD).did!;
		const off = ({ position: p }: Scout) => Math.hypot(p.x - where.x, p.z - where.z);
		return run.scouts!.filter(scoutUp).reduce((a, b) => (off(b) < off(a) ? b : a)).id;
	};
	// Where the blast is to be is settled by the start alone, or the two sides could part before it.
	const blast = script === 'blast' ? blastSeen(run, alone.rules, 0) : null;
	const on = blast?.by ?? nearest();
	const own = colony ? { ...alone, rules: withReference(alone.rules) } : alone;
	const step = (now: Run, t: number) => {
		const was = blast && t === BLIND_LEAD ? mineAt(now, blast.at) : now;
		return stepColony(c, was, own, from + t).step.run;
	};
	return { rules: own.rules, run, ticks: BLIND_TICKS, step, follow: () => on };
}

/** The main street's west half, clear for a good way round in every town. */
const STREET = { x: -120, z: 0 };
const EAST = Math.PI / 2;
/** Who is there, by metres down the street and across it, and which way each looks. */
type About = readonly (readonly [by: number, z: number, heading: number])[];
/** About the Soldier. */
const LED: About = [
	[-8, 4, EAST],
	[-14, -4, 0],
	[-20, 5, -EAST],
	[-26, -5, Math.PI]
];
/** Before the one that falls: two that look its way, and one that looks the other. */
const PASSING: About = [
	[-18, 3, EAST],
	[-24, -4, EAST],
	[-20, -9, -EAST]
];

/** `script` on the main street, with nobody there but the Invid. The last of them is the one brought down. */
function blindStreet(script: 'fall' | 'order', base: RunRules, colony: boolean): Watched {
	const [placeholder] = PLACEHOLDERS;
	const { rules: alone } = unobserved(base, placeholder);
	const { world } = alone.scouts!;
	const about = script === 'order' ? LED : PASSING;
	const scouts = about.map(([by, z, heading], k) =>
		scoutAt(world, { x: STREET.x + by, z }, heading, k + 1)
	);
	const last = scouts.length + 1;
	const heard = { x: STREET.x + 45, y: 0, z: 0 };
	if (script === 'order') {
		// It has heard somebody down the street, and sends them there.
		const chief = soldierAt(world, STREET, EAST, last);
		scouts.push({ ...chief, alert: { ...chief.alert, state: 'heard', at: heard } });
	} else scouts.push(scoutAt(world, STREET, EAST, last));
	const made = startRun(base, { from: 'deck', speed: 0, stages: [], opened: true });
	const rules = colony ? withReference(alone) : alone;
	const falls = FALLS[script];
	const step = (now: Run, t: number) => {
		if (t !== falls) return stepRun(now, HANDS, rules).run;
		const victim = { kind: 'scout', id: last } as const;
		const source = { ...heard, y: 1 };
		return stepRun(applyHit(now, { victim, damage: 99, source }, rules).run, HANDS, rules).run;
	};
	return {
		...{ rules, run: { ...withoutPilot(made, placeholder), scouts }, ticks: STREET_TICKS, step },
		follow: () => null
	};
}

/**
 * `show` in the town of `seed`. `rulesOf` makes a town's rules afresh by the page's own words
 * and `more` over them. Played only as far as it is asked for.
 */
export function colonyTape(
	show: ColonyShow,
	seed: number,
	rulesOf: (more: Readonly<Record<string, string | null>>) => RunRules
): PoseTape {
	const colony = show.kind === 'blind' && playsOf(seed, show.script, show.side) === 'reference';
	const own = { colony: null, swarm: null };
	const watched =
		show.kind === 'observe'
			? observed(show, seed, rulesOf({}))
			: show.script === 'blast' || show.script === 'cell'
				? blindTown(show.script, seed, rulesOf(own), colony)
				: show.script === 'seen' || show.script === 'mixed' || show.script === 'quiet'
					? observed(
							{ kind: 'observe', script: show.script, scouts: USUAL, follow: null },
							seed,
							colony ? withReference(rulesOf(own)) : rulesOf(own)
						)
					: blindStreet(show.script, rulesOf({ ...own, bigger: 'waves' }), colony);
	const { rules, ticks, follow, step } = watched;
	const minds = !!rules.scouts!.colony?.curious;
	const room = roomIn(rules.scouts!.world);
	const momentOf = (now: Run): PoseMoment => {
		const on = follow();
		// As a page of the game has them (core/net/view).
		const seen = now.colony ? shown(now.scouts!, now.colony.tick) : now.scouts!;
		const invid = shapesOf(seen);
		const mindOf = (s: (typeof invid)[number]): PoseMind => {
			const expression = expressionOf(s, 0);
			const { bearing = s.heading } = expression ?? {};
			return {
				...{ expression, tick: 0 },
				...(s.shows?.there === undefined ? {} : { room: room(s, bearing) })
			};
		};
		return {
			invid,
			discs: now.discs ?? [],
			swarm: now.swarm ?? [],
			...(on === null ? {} : { follow: on }),
			...(minds
				? {
						mind: 0,
						scoutMinds: new Map(invid.filter((s) => !s.kind).map((s) => [s.id, mindOf(s)]))
					}
				: {})
		};
	};
	let { run } = watched;
	const played = [momentOf(run)];
	return {
		label:
			show.kind === 'observe'
				? `Replay: nobody there, ${show.script}`
				: `Replay: blind ${show.script}, ${show.side.toUpperCase()}`,
		ticks,
		high: SCOUT.size.y,
		at(tick) {
			const t = Math.min(ticks, Math.max(0, tick));
			while (played.length <= t) {
				run = step(run, played.length - 1);
				played.push(momentOf(run));
			}
			return played[t]!;
		}
	};
}
