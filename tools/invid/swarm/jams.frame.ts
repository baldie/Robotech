// The runner's ticks as ./jams reads them (#3503): what each Invid is about, off the game's own records.
import { openGroundOf, type OpenGround } from '../../../src/core/earth/openGround';
import { SCOUT, type Scout, type ScoutWorld } from '../../../src/core/earth/scout';
import { searchGoal } from '../../../src/core/guide/search';
import type { RunRules } from '../../../src/core/run';
import type { SwarmCase } from './cases';
import { watchJams, type Doing, type Frame, type Report, type Seen, type Spot } from './jams';
import { runCase, type Fact, type Sink, type Summary } from './runner';

/** Nearer the end of its way than this (m), it is there. */
const THERE = SCOUT.there;
/** Its way ends this near where it wants to be (m), or it does not lead there. */
const SHORT = 1.5;

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** Orders name no place, and each may be another one: by where it is, to the metre. */
const named = (what: string, { x, z }: Spot) => `${what} (${Math.round(x)}, ${Math.round(z)})`;

/** Whether `p` is inside building `id`'s lot. */
function inLot(w: ScoutWorld, id: number, { x, z }: Spot): boolean {
	const { lot } = w.layout.buildings[id]!;
	return x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1;
}

/** Where `s` says itself it is going: the order `stepScout` asks in, less what only stops it. */
export function goalOf(
	{ alert, mind, told }: Scout,
	world: ScoutWorld,
	fallen?: (building: number) => boolean
): { readonly goal: string; readonly to: Spot } | null {
	const { places } = world;
	if (told?.via && alert.state !== 'unaware')
		return { goal: named('way round', told.via), to: told.via };
	const post = told?.post;
	if (
		post &&
		post.building !== undefined &&
		!fallen?.(post.building) &&
		alert.state === 'spotted' &&
		alert.at &&
		inLot(world, post.building, alert.at)
	)
		return { goal: named('post', post), to: post };
	if (alert.state === 'spotted' && alert.at) return { goal: 'quarry', to: alert.at };
	if (post) return { goal: named('post', post), to: post };
	if (alert.state === 'heard') {
		const place = mind.place === null ? undefined : places.hiding[mind.place];
		if (place) return { goal: `place ${mind.place}`, to: place };
		const corner = searchGoal(mind.search);
		// Where it lost it and where it thinks it is are one place to it.
		const to = corner ?? alert.at;
		return to && { goal: 'quarry', to };
	}
	const round = places.rounds[mind.next];
	return round ? { goal: `round ${mind.next}`, to: round } : null;
}

/** Whether `s`'s own way leads to `to`, or one on foot would: one cut short where it means to fly does not end there. */
function leads(s: Scout, to: Spot, ground: OpenGround): boolean {
	const free = ground.free(to);
	const there = (way: readonly Spot[]) => !!way.length && apart(way.at(-1)!, free) < SHORT;
	return there(s.mind.way) || there(ground.way(s.position, to));
}

function doingOf(f: Fact, s: Scout, to: Spot | null, ground: () => OpenGround): Doing {
	const { mind, told, flight, alert } = s;
	if (flight) return flight.phase === 'air' ? 'fly' : 'wait';
	if (s.claw) return 'claw';
	if (told?.look) return 'called';
	if (mind.tends) return 'tend';
	if (mind.peek !== undefined) return 'look';
	if (mind.dwellMs > 0) return told?.post && alert.state === 'unaware' ? 'post' : 'look';
	if (mind.stuck) return 'blocked';
	if (!to) return 'idle';
	// It stops short of its quarry, and has no way at all while it looks at something.
	const short = alert.state === 'unaware' ? 0 : SCOUT.stand;
	if (!mind.way.length) return apart(f, to) > short + THERE ? 'wait' : 'idle';
	const near = f.sees && apart(f, to) <= short + THERE;
	if (near || f.left <= THERE) return leads(s, to, ground()) ? 'idle' : 'blocked';
	return leads(s, to, ground()) ? 'move' : 'blocked';
}

/** A sink for `runCase` that tells `see` what everybody was doing. */
export const frames =
	(see: (f: Frame) => void): Sink =>
	({ ms, invid }, { step, rules }) =>
		see({ ms, invid: invid.map((f, k) => seenOf(f, step.run.scouts![k]!, rules)) });

function seenOf(f: Fact, s: Scout, rules: RunRules): Seen {
	const { world } = rules.scouts!;
	const at = f.up ? goalOf(s, world, rules.ruins?.fallen) : null;
	const ground = () => openGroundOf(world.layout, world.world, rules.ruins?.fallen);
	return {
		...{ id: f.id, up: f.up, judged: f.role === 'scout', x: f.x, z: f.z },
		// A Soldier's mind is its own (core/earth/soldier): nothing here can read it.
		doing: f.up && f.role === 'scout' ? doingOf(f, s, at?.to ?? null, ground) : 'idle',
		...{ goal: at?.goal ?? null, to: at && { x: at.to.x, z: at.to.z } },
		...{ left: f.left, contact: f.contact }
	};
}

/** `c` played, and watched for jams. */
export function watchCase(
	c: SwarmCase,
	also?: Sink
): { readonly summary: Summary; readonly report: Report } {
	const jams = watchJams();
	const see = frames(jams.see);
	const summary = runCase(c, (tick, game) => {
		also?.(tick, game);
		see(tick, game);
	});
	return { summary, report: jams.report() };
}
