/**
 * How one Invid tells the others what to do (#3424). David: "In the show, the
 * soldiers were the smart ones. [...] They should direct the other invid", and of
 * the two Royal Command Battloids: "Both are cunning and will direct others to
 * your position. They do not take orders from soldiers."
 *
 * An order is only words: go there, you that side and you the other, leave that
 * alone. It holds what whoever gave it knows, a place, and never the player; what
 * each does with it is its own (./scout, ./soldier).
 *
 * - **First a call** (`call`): every one near enough to hear it stops and turns to it.
 * - **Then the order** (`give`): they go, half round one side and half the other.
 * - **It goes by rank** (`RANK`): each takes orders from those over it alone, and
 *   while it has one from higher up it hears nobody lower. So a Royal Command
 *   Battloid (#3432) needs only to `give` one: a Soldier takes it, and no
 *   Soldier's own can undo it.
 * - **A house** (`Order.posts`) is watched while a Soldier goes in: one at each door
 *   first, till it has done (`dismiss`).
 * - **With whoever gave it down** (`cutStrings`) it is over: they stop, look
 *   about, and have only their own eyes again.
 *
 * What each was told is on its own record (`Scout.told`). Engine-free, nothing
 * random. Every number is a guess (taste:pacing), not yet seen by David.
 */
import { createAlert } from '../guide/alert';
import { clamp, type Vec3 } from '../math';
import { openGroundOf, type Spot } from './openGround';
import {
	LEFT_ALONE,
	SCOUT,
	scoutUp,
	type Place,
	type Scout,
	type ScoutMind,
	type ScoutWorld
} from './scout';
import type { InvidKind } from './tremors';

export const ORDERS = {
	/** A call is heard this far off (m). */
	reach: 80,
	/** An order wears off after this long (ms). */
	lastsMs: 30_000,
	/** One that watches a door does for this long (ms), if nobody calls it off. */
	watchMs: 180_000,
	/** One that has been called waits no longer than this for the order (ms). */
	callMs: 3000,
	/** With whoever gave it down, it stands and looks about this long (ms). */
	lostMs: 1300,
	/** Going round, they pass this far to the side of the place (m), and give up going round after this long (ms). */
	flank: 26,
	viaMs: 15_000,
	/** Told to leave a decoy alone, it feels none this near the spot (m). */
	leave: LEFT_ALONE,
	/** Two posts round a house keep at least this far apart (m): wider than `apart.least + there`, so neither shoves the other off. */
	postGap: 5
} as const;

/** A door of a house, for watching from outside. */
export interface HouseDoor {
	readonly gate: Spot;
	readonly out: Spot;
	readonly at: Spot;
}

/**
 * Where a house is watched from (#3424, #3619): each door first, then each side
 * without a door, then flanking spots and outer rings on open ground, never nearer
 * each other than `ORDERS.postGap` so posted Scouts settle without shoving each other off.
 */
export function housePosts(
	w: ScoutWorld,
	house: number,
	doors: readonly HouseDoor[],
	by: number,
	want: number,
	fallen?: (building: number) => boolean
): Place[] {
	const { lot } = w.layout.buildings[house]!;
	const ground = openGroundOf(w.layout, w.world, fallen);
	const gap = ORDERS.postGap;
	const posts: Place[] = [];
	const clear = (x: number, z: number, look: Spot, snap: number): boolean => {
		const q = ground.free({ x, z });
		if (apart(q, { x, z }) > snap) return false;
		if (posts.some((a) => apart(a, q) < gap)) return false;
		posts.push({ x: q.x, z: q.z, look, building: house });
		return true;
	};
	interface Anchor {
		readonly base: Spot;
		readonly out: Spot;
		readonly tan: Spot;
		readonly door?: Spot;
	}
	const midX = (lot.x0 + lot.x1) / 2;
	const midZ = (lot.z0 + lot.z1) / 2;
	const doorAnchors: Anchor[] = doors.map((d) => ({
		base: d.gate,
		out: d.out,
		tan: { x: -d.out.z, z: d.out.x },
		door: d.at
	}));
	const sideAnchors: Anchor[] = [
		{ base: { x: lot.x0, z: midZ }, out: { x: -1, z: 0 }, tan: { x: 0, z: 1 } },
		{ base: { x: lot.x1, z: midZ }, out: { x: 1, z: 0 }, tan: { x: 0, z: -1 } },
		{ base: { x: midX, z: lot.z0 }, out: { x: 0, z: -1 }, tan: { x: -1, z: 0 } },
		{ base: { x: midX, z: lot.z1 }, out: { x: 0, z: 1 }, tan: { x: 1, z: 0 } }
	];
	const lookFor = (a: Anchor, x: number, z: number): Spot =>
		a.door ?? { x: clamp(x, lot.x0, lot.x1), z: clamp(z, lot.z0, lot.z1) };

	// Each door first, then each side of the house with no door nearby.
	for (const a of doorAnchors) clear(a.base.x + a.out.x * by, a.base.z + a.out.z * by, a.door!, 2);
	const doorPosts = [...posts];
	for (const a of sideAnchors) {
		const x = a.base.x + a.out.x * by;
		const z = a.base.z + a.out.z * by;
		if (doorPosts.every((d) => apart({ x, z }, d) > 2 * by)) clear(x, z, a.base, 2);
	}
	// Flanking spots along the doors and sides, then outer rings, until `want` fit.
	const anchors = [...doorAnchors, ...sideAnchors];
	for (let ring = 0; ring < 4 && posts.length < want; ring++) {
		const depth = by + ring * gap;
		const steps = ring === 0 ? [1, -1, 2, -2, 3, -3] : [0, 1, -1, 2, -2, 3, -3, 4, -4];
		for (const step of steps) {
			if (posts.length >= want) break;
			for (const a of anchors) {
				if (posts.length >= want) break;
				const x = a.base.x + a.out.x * depth + a.tan.x * step * gap;
				const z = a.base.z + a.out.z * depth + a.tan.z * step * gap;
				clear(x, z, lookFor(a, x, z), 1e-6);
			}
		}
	}
	return posts;
}

/** Who can tell whom: each only those under it. */
export const RANK: Readonly<Record<InvidKind, number>> = {
	scout: 0,
	shockTrooper: 0,
	enforcer: 0,
	soldier: 1,
	royalCommand: 2
};

/**
 * A black Royal Command Battloid's (#4359), the rank and file's: over a Soldier, and under
 * Corg's and Sera's, whose orders it takes. Scout's pick.
 */
export const BLACK_RANK = 1.5;

/** What is said: go to `at`, where the quarry was last seen or heard, and leave what lies at each of `leave` alone. */
export interface Order {
	/** Who gave it, and how high they stand. */
	readonly by: number;
	readonly rank: number;
	readonly at: Vec3;
	readonly leave: readonly Vec3[];
	/** Their quarry is in a house: where to watch it from, its doors first. */
	readonly posts?: readonly Place[];
}

/** What one has been told, as it keeps it. */
export interface Told {
	readonly by: number;
	readonly rank: number;
	/** Called, and waiting for it; on its way; or whoever gave it is down. */
	readonly phase: 'call' | 'go' | 'lost';
	/** Ms into the phase. */
	readonly ms: number;
	/** Where it was sent; until then, where the call came from. */
	readonly at: Vec3;
	/** It goes round by here first. */
	readonly via?: Spot;
	readonly leave: readonly Vec3[];
	/** It stands here, and watches (`Order.posts`). */
	readonly post?: Place;
	/** It stands still and looks at this. */
	readonly look?: Spot;
	/** The way it faced as the strings were cut (radians). */
	readonly faced?: number;
}

/** Whoever calls: one of theirs, or anything that outranks them. */
export interface Caller {
	readonly id: number;
	readonly rank: number;
	readonly position: Vec3;
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
export const rankOf = (s: Scout): number =>
	s.royal?.hue === 'black' ? BLACK_RANK : RANK[s.kind ?? 'scout'];

/** Its quarry is right in front of it: nothing anybody says matters more. */
const atHand = (s: Scout) =>
	s.alert.state === 'spotted' &&
	s.alert.sees &&
	!!s.alert.at &&
	apart(s.alert.at, s.position) < SCOUT.sure;

/** Whether `s` would hear `by` call, and heed it. */
export const heeds = (s: Scout, by: Caller): boolean =>
	scoutUp(s) &&
	// On its way down out of the sky (#3431) it hears nobody.
	!s.flight?.sky &&
	s.id !== by.id &&
	rankOf(s) < by.rank &&
	!(s.told && s.told.phase !== 'lost' && s.told.rank > by.rank) &&
	apart(s.position, by.position) <= ORDERS.reach &&
	!atHand(s);

/** `invid` as `by` calls: those that heed it stop, and look at it. */
export const call = (invid: readonly Scout[], by: Caller): readonly Scout[] =>
	invid.map((s) => {
		if (!heeds(s, by)) return s;
		const { id, rank, position: at } = by;
		return { ...s, told: { by: id, rank, phase: 'call', ms: 0, at, look: at, leave: [] } };
	});

/** `mind` with nothing it was looking for, or bent over, in it. */
function cleared(mind: ScoutMind): ScoutMind {
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = {
		...mind,
		looked: [],
		place: null,
		fled: null,
		dwellMs: 0,
		thinkMs: 0
	};
	delete out.search;
	delete out.peek;
	delete out.felt;
	delete out.tends;
	return out;
}

/** `invid` as `from` gives `order`: those that heed it go, half of them round each side of the place. */
export function give(invid: readonly Scout[], from: Caller, order: Order): readonly Scout[] {
	const { by, rank, at, leave, posts } = order;
	const hear = invid.filter((s) => heeds(s, from));
	const far = apart(from.position, at);
	const [ux, uz] =
		far > 1e-6 ? [(at.x - from.position.x) / far, (at.z - from.position.z) / far] : [0, 1];
	/** How far to one side of the line from it to the place `p` is. */
	const across = (p: Spot) => (p.x - at.x) * -uz + (p.z - at.z) * ux;
	const goers = hear
		.filter((s) => !s.kind)
		.sort((a, b) => across(b.position) - across(a.position) || a.id - b.id);
	const via = (s: Scout): Spot | null => {
		const k = goers.indexOf(s);
		if (k < 0 || goers.length < 2 || apart(s.position, at) < ORDERS.flank) return null;
		const by = k < goers.length / 2 ? ORDERS.flank : -ORDERS.flank;
		return { x: at.x - uz * by, z: at.z + ux * by };
	};
	// Each open post in turn to whoever is nearest it: never two Scouts on one spot (#3619).
	const taken = invid
		.filter((s) => !hear.includes(s) && scoutUp(s) && s.told?.phase === 'go' && s.told.post)
		.map((s) => s.told!.post!);
	const open = posts?.filter((p) => taken.every((t) => apart(p, t) >= SCOUT.apart.least));
	const posted = new Map<Scout, Place>();
	for (let k = 0; open && k < open.length && posted.size < goers.length; k++) {
		const p = open[k]!;
		const [near] = goers
			.filter((s) => !posted.has(s))
			.sort((a, b) => apart(a.position, p) - apart(b.position, p));
		posted.set(near!, p);
	}
	return invid.map((s) => {
		if (!hear.includes(s)) return s;
		const post = posted.get(s);
		const round = post ? null : via(s);
		const told: Told = {
			by,
			rank,
			phase: 'go',
			ms: 0,
			at,
			leave,
			...(round ? { via: round } : {}),
			...(post ? { post } : {})
		};
		// One that sees them itself knows better than it can be told.
		if (s.alert.state === 'spotted' && s.alert.sees) return { ...s, told };
		return {
			...s,
			told,
			// One at a door waits for what comes out: it has nowhere to go and look.
			alert: post ? createAlert() : { ...createAlert(), state: 'heard', at },
			mind: cleared(s.mind)
		};
	});
}

/**
 * `invid` as `from`, who goes on seeing its quarry, says again where (#3432): those it has
 * sent already are sent on to there, by the side they were going round, and stand where
 * they were told to watch a house from. Anybody else who heeds it is sent as by `give`.
 */
export function keepOn(invid: readonly Scout[], from: Caller, order: Order): readonly Scout[] {
	const { at, posts, leave } = order;
	const house = posts?.[0]?.building;
	const minds = (s: Scout) =>
		scoutUp(s) &&
		s.told?.by === from.id &&
		s.told.phase === 'go' &&
		// Told to watch another house, or none, or none yet: that is a new order.
		(s.kind ? undefined : house) === s.told.post?.building;
	const taken = invid.filter(minds).flatMap((s) => (s.told?.post ? [s.told.post] : []));
	const free =
		posts && taken.length
			? posts.filter((p) => taken.every((t) => apart(p, t) >= SCOUT.apart.least))
			: undefined;
	const sent = new Map(
		give(
			invid.filter((s) => !minds(s)),
			from,
			free ? { ...order, posts: free } : order
		).map((s) => [s.id, s])
	);
	return invid.map((s) => {
		if (!minds(s)) return sent.get(s.id)!;
		// Still on its way round, its time for that runs on (`viaMs`).
		const told: Told = { ...s.told!, ms: s.told!.via ? s.told!.ms : 0, at, leave };
		if ((s.alert.state === 'spotted' && s.alert.sees) || told.post) return { ...s, told };
		// What its own eyes have begun to make out goes on: only where it looks is new.
		const { seeMs, sees, lookMs } = s.alert;
		return { ...s, told, alert: { ...createAlert(), state: 'heard', at, seeMs, sees, lookMs } };
	});
}

/**
 * Whether `by` can send `s` to look about: it knows of nobody, and nobody else has told it
 * anything. Never an Enforcer (#3426): it does not look at a place, it fires at it.
 */
export const idle = (s: Scout, by: number): boolean =>
	s.kind !== 'enforcer' &&
	(s.told ? s.told.by === by && s.told.phase === 'call' : s.alert.state === 'unaware');

/** `invid` with `say` said to those of them that are `whom` alone. */
export function among(
	invid: readonly Scout[],
	whom: (s: Scout) => boolean,
	say: (some: readonly Scout[]) => readonly Scout[]
): readonly Scout[] {
	const said = new Map(say(invid.filter(whom)).map((s) => [s.id, s]));
	return invid.map((s) => said.get(s.id) ?? s);
}

/** `invid` as `by`, who told some of them, goes down: those stop and look about, with only their own eyes to go by. */
export const cutStrings = (invid: readonly Scout[], by: number): readonly Scout[] =>
	invid.map((s) => {
		if (s.told?.by !== by) return s;
		if (s.alert.state === 'spotted' && s.alert.sees) return untold(s);
		const told: Told = {
			by,
			rank: 0,
			phase: 'lost',
			ms: 0,
			at: s.position,
			leave: [],
			look: ahead(s.position, s.heading),
			faced: s.heading
		};
		return { ...s, told, alert: createAlert(), mind: cleared(s.mind) };
	});

/** `invid` with those `by` has watching a house let go: back to their rounds. */
export const dismiss = (invid: readonly Scout[], by: number): readonly Scout[] =>
	invid.map((s) => (s.told?.post && s.told.by === by ? untold(s) : s));

const ahead = (p: Spot, yaw: number): Spot => ({
	x: p.x + Math.sin(yaw) * 5,
	z: p.z + Math.cos(yaw) * 5
});

function untold(s: Scout): Scout {
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.told;
	return out;
}

/** `s` with what it was told a step on: round the side it was sent, tired of waiting, or free again. */
export function toldOn(s: Scout, dtMs: number): Scout {
	const { told } = s;
	if (!told) return s;
	const ms = told.ms + dtMs;
	if (told.phase === 'call')
		return ms > ORDERS.callMs ? untold(s) : { ...s, told: { ...told, ms } };
	if (told.phase === 'lost') {
		if (ms > ORDERS.lostMs || s.alert.state === 'spotted') return untold(s);
		// A look to each side.
		const yaw = (told.faced ?? s.heading) + 1.1 * Math.sin((ms / ORDERS.lostMs) * 2 * Math.PI);
		return { ...s, told: { ...told, ms, look: ahead(s.position, yaw) } };
	}
	if (ms > (told.post ? ORDERS.watchMs : ORDERS.lastsMs)) return untold(s);
	const { via, ...rest } = told;
	const round = via && apart(s.position, via) > 4 && ms < ORDERS.viaMs && !atHand(s);
	return { ...s, told: { ...rest, ms, ...(round ? { via } : {}) } };
}
