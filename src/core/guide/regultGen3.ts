/**
 * Regult Gen 3 (#2672): how a walking Regult moves in a fight with a machine it
 * has spotted. Gen 1 picks what it is after (attack, search, withdraw); Gen 2
 * adds giving up a lost search. Neither has a say in its feet. Here a learned
 * lookup picks one of four moves while it is engaged, and guide/roam carries it
 * out under the same telegraph, sight, muzzle, retreat and street rules as ever:
 *
 * - hold: stands at its place, side-stepping between bursts (guide/footwork);
 * - advance: down the streets toward where it has you, no nearer than `near`;
 * - backpedal: back down its street, still facing you;
 * - reposition: round to another intersection with a line to where it has you.
 *
 * It decides from what it perceives and from an encounter memory: how many of
 * its recent looks at you came to nothing, where it stood for them, when it last
 * fired or was hit, whether its last move got it anywhere. All of it fades, and
 * a cold trail is forgotten. Nothing here reads where a hidden player is, a city
 * seed or a coordinate as such (Decision 0021).
 *
 * Trained offline (tools/regult/gen3). Only runs when a lab is handed a Gen 3
 * policy (`Experiment.gen3`). Engine-free, no clock, no rolls.
 */
export const GEN3_SCHEMA = 'regult-gen3/obs-v1';
export const MOVES = ['hold', 'advance', 'backpedal', 'reposition'] as const;
export type Move = (typeof MOVES)[number];

export const GEN3 = {
	/** It thinks again this often, ms, and at once when it gains or loses sight, is hit, or gets where it was going. */
	everyMs: 800,
	/** It never advances nearer than this, metres. */
	near: 35,
	/** Backing up further than this share of its stand-off is leaving the fight. */
	far: 1.5,
	/** Out of sight this long, ms, it is a cold look and not a blink. */
	blinkMs: 1500,
	/** In view this long without a shot, ms, a look has come to nothing though it goes on. */
	lookMs: 4000,
	/** A look that finds you this far from where it had you, metres, was worth it: it scouted. */
	news: 15,
	/** Failed looks fade with this time constant, ms. */
	fadeMs: 20000,
	/** It remembers this many places it looked from for nothing, each this long, ms... */
	spots: 4,
	spotMs: 30000,
	/** ...and is at one again inside this, metres. */
	spotReach: 12,
	/** Fired inside this, ms: the fight is getting somewhere. */
	firedMs: 6000,
	/** Hit inside this, ms: it is under fire. */
	hitMs: 3000,
	/** Asked to move and going nowhere this long, ms: that way is no good. */
	stuckMs: 700,
	/** With no contact this long, ms, it forgets the whole encounter. */
	forgetMs: 30000
} as const;

interface Flat {
	readonly x: number;
	readonly z: number;
}

/** One pod's engagement, plain data on its roam state. */
export interface Engagement {
	readonly move: Move;
	/** Ms to its next decision. */
	readonly nextMs: number;
	/** Where a reposition is bound; null for any other move. */
	readonly goal: Flat | null;
	readonly saw: boolean;
	/** Ms of this look since it began, last fired or last counted as failed. */
	readonly lookMs: number;
	/** This look has been worth it: it fired, or found you somewhere new. */
	readonly paid: boolean;
	/** Ms since it last had contact. */
	readonly coldMs: number;
	/** Looks that came to nothing, fading. */
	readonly failed: number;
	/** Where it stood for them, newest first. */
	readonly spots: readonly (Flat & { readonly ms: number })[];
	/** Ms since it last fired, and since it was last hit; capped at `forgetMs`. */
	readonly firedMs: number;
	readonly hitMs: number;
	/** Its hits taken as last seen (guide/footwork `markOf`). */
	readonly mark: number;
	/** Ms its chosen move has got it nowhere. */
	readonly stuckMs: number;
	/** Where it last had you. */
	readonly at: Flat;
}

/** What a pod perceives this step. */
export interface View {
	/** Where it stands, and how fast it is going over the ground, m/s. */
	readonly eye: Flat;
	readonly speed: number;
	/** Where it has you: seen, heard or remembered. */
	readonly at: Flat;
	readonly sees: boolean;
	/** Its guns' line to you, asked only when it decides, and only while it sees you. */
	readonly line: () => boolean;
	readonly standoff: number;
	/** Hull critical or shield nearly gone. */
	readonly weak: boolean;
	/** It fired last step. */
	readonly fired: boolean;
	readonly mark: number;
	/** The mover overrode its last move, so it was not the move that failed. */
	readonly overridden: boolean;
	/** Another intersection with a line to where it has you; null for none. Not one of `avoid`. */
	readonly angle: (avoid: readonly Flat[]) => Flat | null;
	readonly dtMs: number;
}

/** What the lookup reads: each a small bucket. The last four are its encounter memory. */
export interface Gen3Obs {
	/** 0 sees you and its guns are clear; 1 sees you, guns blocked; 2 just lost you; 3 lost you a while ago. */
	readonly contact: number;
	/** 0 inside 40% of its stand-off, 1 inside it, 2 beyond. */
	readonly range: number;
	/** 1 weak or under fire. */
	readonly pressed: number;
	/** Failed looks: 0, 1, or 2 and more. */
	readonly failed: number;
	/** 1 it fired lately. */
	readonly fired: number;
	/** 1 it stands where a look has already failed. */
	readonly stale: number;
	/** 1 its last move got it nowhere. */
	readonly stuck: number;
}

export const OBS_SIZES = [4, 3, 2, 3, 2, 2, 2] as const;
export const GEN3_ROWS = OBS_SIZES.reduce((a, b) => a * b, 1);

export function gen3Row(o: Gen3Obs): number {
	return [o.contact, o.range, o.pressed, o.failed, o.fired, o.stale, o.stuck].reduce(
		(row, v, k) => row * OBS_SIZES[k]! + v,
		0
	);
}

/** The compact table: for each row, the four moves' digits (into MOVES), best first. */
export interface Gen3Table {
	readonly schema: typeof GEN3_SCHEMA;
	readonly id: string;
	/** False: trained and read without its encounter memory (the ablation). */
	readonly memory: boolean;
	readonly rows: string;
}

/** Ranks the moves, best first. The game's is a table; a trainer may hand in its own. */
export interface Gen3Policy {
	readonly id: string;
	readonly memory: boolean;
	readonly rank: (o: Gen3Obs, e: Engagement, v: View) => readonly Move[];
}

export function validGen3(p: unknown): p is Gen3Table {
	if (!p || typeof p !== 'object') return false;
	const q = p as Partial<Gen3Table>;
	if (
		q.schema !== GEN3_SCHEMA ||
		typeof q.id !== 'string' ||
		typeof q.memory !== 'boolean' ||
		typeof q.rows !== 'string' ||
		q.rows.length !== GEN3_ROWS * MOVES.length
	)
		return false;
	for (let k = 0; k < GEN3_ROWS; k++)
		if ([...q.rows.slice(k * 4, k * 4 + 4)].sort().join('') !== '0123') return false;
	return true;
}

export function gen3Policy(table: Gen3Table): Gen3Policy {
	const ranks = Array.from({ length: GEN3_ROWS }, (_, k) =>
		[...table.rows.slice(k * 4, k * 4 + 4)].map((d) => MOVES[Number(d)]!)
	);
	return { id: table.id, memory: table.memory, rank: (o) => ranks[gen3Row(o)]! };
}

/** Always the same move where it is legal: the controls. */
export function constantGen3(move: Move): Gen3Policy {
	const rank = [move, ...MOVES.filter((m) => m !== move)];
	return { id: `always-${move}`, memory: false, rank: () => rank };
}

const flat = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);

/** The observation; with `memory` off, its memory reads as a fresh encounter. */
export function observeGen3(e: Engagement, v: View, memory = true): Gen3Obs {
	const share = flat(v.eye, v.at) / v.standoff;
	return {
		contact: v.sees ? (v.line() ? 0 : 1) : e.coldMs < GEN3.blinkMs ? 2 : 3,
		range: share < 0.4 ? 0 : share < 1 ? 1 : 2,
		pressed: v.weak || e.hitMs < GEN3.hitMs ? 1 : 0,
		failed: !memory || e.failed < 0.5 ? 0 : e.failed < 1.5 ? 1 : 2,
		fired: memory && e.firedMs < GEN3.firedMs ? 1 : 0,
		stale: memory && e.spots.some((s) => flat(s, v.eye) < GEN3.spotReach) ? 1 : 0,
		stuck: memory && e.stuckMs >= GEN3.stuckMs ? 1 : 0
	};
}

/** An encounter begun: nothing tried yet. */
export function createEngagement(at: Flat, mark: number): Engagement {
	return {
		move: 'hold',
		nextMs: 0,
		goal: null,
		saw: false,
		lookMs: 0,
		paid: false,
		coldMs: 0,
		failed: 0,
		spots: [],
		firedMs: GEN3.forgetMs,
		hitMs: GEN3.forgetMs,
		mark,
		stuckMs: 0,
		at: { x: at.x, z: at.z }
	};
}

/** One fixed step of its memory. Null once the trail is cold. */
export function rememberGen3(was: Engagement, v: Omit<View, 'line' | 'angle'>): Engagement | null {
	const coldMs = v.sees ? 0 : was.coldMs + v.dtMs;
	if (coldMs >= GEN3.forgetMs) return null;
	const older = (ms: number) => Math.min(GEN3.forgetMs, ms + v.dtMs);
	let { lookMs, paid } = was;
	let failed = was.failed * Math.exp(-v.dtMs / GEN3.fadeMs);
	let spots = was.spots.map((s) => ({ ...s, ms: s.ms + v.dtMs })).filter((s) => s.ms < GEN3.spotMs);
	const nothing = () => {
		failed += 1;
		spots = [
			{ x: v.eye.x, z: v.eye.z, ms: 0 },
			...spots.filter((s) => flat(s, v.eye) >= GEN3.spotReach)
		].slice(0, GEN3.spots);
	};
	if (v.sees && !was.saw) {
		lookMs = 0;
		// Scouting: a look that moves what it knows was not wasted, shot or no shot.
		paid = flat(v.at, was.at) >= GEN3.news;
	}
	if (v.fired) {
		if (!paid) failed *= 0.5;
		paid = true;
		lookMs = 0;
	} else if (v.sees) {
		lookMs += v.dtMs;
		if (lookMs >= GEN3.lookMs) {
			nothing();
			lookMs = 0;
		}
	} else if (was.saw && !paid) nothing();
	const still = was.move !== 'hold' && !v.overridden && v.speed < 1;
	return {
		...was,
		saw: v.sees,
		lookMs: v.sees ? lookMs : 0,
		paid: v.sees && paid,
		coldMs,
		failed,
		spots,
		firedMs: v.fired ? 0 : older(was.firedMs),
		hitMs: v.mark !== was.mark ? 0 : older(was.hitMs),
		mark: v.mark,
		stuckMs: still ? was.stuckMs + v.dtMs : v.speed >= 1 ? 0 : was.stuckMs,
		at: { x: v.at.x, z: v.at.z }
	};
}

/** What a decision was made on, for the inspector and the trainer. */
export interface Gen3Choice {
	readonly obs: Gen3Obs;
	readonly legal: readonly Move[];
}

/** One fixed step of an engagement: its memory, then, when it is time, its next move. */
export function stepEngagement(
	was: Engagement,
	v: View,
	policy: Gen3Policy
): { readonly engagement: Engagement; readonly decided: Gen3Choice | null } | null {
	const e = rememberGen3(was, v);
	if (!e) return null;
	const nextMs = was.nextMs - v.dtMs;
	const there = !!e.goal && flat(v.eye, e.goal) < 6;
	if (nextMs > 0 && v.sees === was.saw && v.mark === was.mark && !there)
		return { engagement: { ...e, nextMs }, decided: null };
	const obs = observeGen3(e, v, policy.memory);
	const gap = flat(v.eye, v.at);
	// Bound for a place already, it keeps it; else the best one it knows of now.
	const goal = e.goal && !there && obs.stuck === 0 ? e.goal : v.angle(policy.memory ? e.spots : []);
	const legal = MOVES.filter((m) =>
		m === 'advance'
			? gap > GEN3.near
			: m === 'backpedal'
				? gap < v.standoff * GEN3.far
				: m === 'reposition'
					? !!goal
					: true
	);
	const move = policy.rank(obs, e, v).find((m) => legal.includes(m)) ?? 'hold';
	return {
		engagement: {
			...e,
			move,
			nextMs: GEN3.everyMs,
			goal: move === 'reposition' ? goal : null,
			stuckMs: move === e.move ? e.stuckMs : 0
		},
		decided: { obs, legal }
	};
}
