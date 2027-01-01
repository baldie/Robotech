// What a Scout's bearing shows of what is on its mind (#4061; the design is
// tools/invid/swarm/colony-v2.md, section 5): a layer over how ./scoutMoves has it on its
// rounds. It reads core's `expressionOf` (#4059) and its record, and decides nothing.
//
// Its eye goes first, then its shell cocks to one side, then one claw comes loose. That claw is
// never the one it strikes with, and it cocks away from the leg it hangs over when hurt, so
// curious looks like neither a wind-up nor a limp. Its feet stay where ./scoutLegs has them.
//
// Anything of the game's own (`expressionOf` null: alert, claw, flight, a blow) lets go of all of
// it at once; under orders its eye goes by those (`ordered`). A run that keeps no evidence has none of it: Earth's Directed C is drawn
// as it was. Every number is a guess (taste: pacing, silhouettes), not yet seen by David.
import { expressionOf, thereFor, type Expression } from '../../core/earth/colony/expression';
import type { Following } from '../../core/earth/colony/signals';
import { ORDERS } from '../../core/earth/invidOrders';
import { STEP_MS } from '../../core/loop';
import type { Scout, ScoutWorld } from '../../core/earth/scout';
import { clamp, type Vec3 } from '../../core/math';
import { ray } from '../../core/world/occlusion';
import { REGARD } from './regard';
import type { Arm } from './scoutMoves';

/** What it is told of a Scout's mind, by whoever has the run (or a tape: ../invidPoses). */
export interface Minds {
	/** What its bearing should say; null: a pose of the game's own has the body. */
	expression(s: Scout): Expression | null;
	/** The ledger's tick for it, which its record counts by. */
	tick(s: Scout): number;
	/** How far (m) from its middle, `bearing` on the map, there is nothing solid. Absent: open ground. */
	room?(s: Scout, bearing: number): number;
}

/** Everybody's at the ledger's `tick`, by their own records, their claws kept out of what is solid in `world`. */
export const mindsAt = (tick: number, world?: Pick<ScoutWorld, 'sight'>): Minds => ({
	expression: (s) => expressionOf(s, tick),
	tick: () => tick,
	...(world ? { room: roomIn(world) } : {})
});

/** Each part of it, 0 to 1 but where said. */
export interface Mien {
	/** Where its eye is turned (radians, the way a heading grows), and how far that has the eye off its sweep. */
	eye: number;
	fix: number;
	/** How far the eye's light is full on. */
	lit: number;
	/** Its shell turned after the eye, radians the same way. */
	turn: number;
	/** The shell cocked to one side; the free claw loose. */
	cock: number;
	loose: number;
	/** Leant at the thing, and the free claw out to it. */
	lean: number;
	probe: number;
	/** Down on folded legs, both pincers before its eye; and thrown back a little first. */
	brace: number;
	recoil: number;
	/** The free claw at its eye, wiping it. */
	groom: number;
}
type Part = keyof Mien;
const NONE: Mien = Object.freeze({
	...{ eye: 0, fix: 0, lit: 0, turn: 0, cock: 0, loose: 0 },
	...{ lean: 0, probe: 0, brace: 0, recoil: 0, groom: 0 }
});
const PARTS = Object.keys(NONE) as Part[];
export const plainMien = (): Mien => ({ ...NONE });

/** How soon each part follows, ms: its eye long before the rest. */
const AFTER: Readonly<Record<Part, number>> = {
	...{ eye: 45, fix: 45, lit: 60, turn: 170, cock: 150, loose: 190 },
	...{ lean: 190, probe: 100, brace: 60, recoil: 35, groom: 90 }
};
/** All of it, once the game has the body: gone well before a claw is up. */
const LET_GO = 45;

/** The furthest its eye turns (as when it searches), and its shell after it, radians. */
export const EYE_MOST = 0.6;
export const TURN_MOST = 0.16;
/** Ticks into a thing its shell cocks, and its claw comes loose: the eye is there by then. */
export const ONSET = { cock: 8, loose: 14 } as const;
/** Ticks: thrown back this long, and its pincers up from here. */
const START = { recoil: 6, brace: 4 } as const;
/** Ticks into two things at once that it looks back at the first of them. */
const BACK = { from: 16, to: 44 } as const;
/** Ticks after it got there: it leans in, puts a claw out, and takes it back before it goes. */
export const PROBE = { lean: 8, out: 18, back: 62, up: 74 } as const;
/** It wipes its eye this far into a stop on its rounds, for so long (ms), at so many of them. */
export const GROOM = { from: 130, ms: 560, of: 5, at: 3 } as const;
/** Room its claw wants before it goes out (m from its middle), and the least that lets it out at all. */
export const ROOM = { all: 2.6, least: 2.1 } as const;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (k: number) => k * k * (3 - 2 * k);
/** 0 to 1, the same for the same two numbers and like no other's. */
const own = (id: number, n: number) => {
	const v = Math.sin(id * 127.1 + n * 311.7) * 43758.5453;
	return v - Math.floor(v);
};

/** How far an eye that can turn `EYE_MOST` turns to what is `off` round: as far as it goes, and ahead again for what is right behind, so it never flips from side to side. */
export function eyeTo(off: number): number {
	const a = wrap(off);
	const behind = smooth(clamp((Math.PI - Math.abs(a)) / 0.7, 0, 1));
	return clamp(a, -EYE_MOST, EYE_MOST) * behind;
}

/** Its eye with nothing on its mind: still, then somewhere else, each Scout in its own time. */
function idles({ id, mind }: Scout): number {
	const every = 650 + 500 * own(id, 0);
	return 0.6 * (own(id, 1 + Math.floor(mind.ms / every + own(id, 2))) - 0.5);
}

/** Whether it wipes its eye now: at some of the places it stops at, and not at a plant. */
function grooms({ id, mind, speed }: Scout): boolean {
	const { from, ms, of, at } = GROOM;
	if (mind.tends || speed > 0.5 || (id * 3 + mind.next * 2) % of >= at) return false;
	return mind.dwellMs >= from && mind.dwellMs < from + ms;
}

/** At a loss: about where it is, once and a half each way, and no more of it as `k` goes to 1. */
function looksAbout(k: number): Partial<Mien> {
	const left = clamp(1 - k, 0, 1);
	return {
		...{ eye: 0.5 * Math.sin(k * 3 * Math.PI) * left, fix: 1, lit: left },
		...{ cock: 0.3 * left, loose: 0.3 * left }
	};
}

/**
 * What an order has its eye do (#4065), as the rest of the Invid's do (./regard): to whoever
 * calls it, then to the place, and about it once with nobody to lead it. Null once it is on its
 * way. Core turns its body and holds it still: this only goes ahead of that.
 */
function ordered(s: Scout, { does, at, ms, since }: Following): Partial<Mien> | null {
	if (does === 'lost') return looksAbout(ms / ORDERS.lostMs);
	if (!at || (does === 'sent' && since >= REGARD.sentMs)) return null;
	const { x, z } = s.position;
	const near = Math.hypot(at.x - x, at.z - z) < 0.5;
	const eye = near ? 0 : eyeTo(Math.atan2(at.x - x, at.z - z) - s.heading);
	const turns = since / STEP_MS >= ONSET.cock;
	return { eye, fix: 1, lit: 1, turn: turns ? clamp(0.3 * eye, -TURN_MOST, TURN_MOST) : 0 };
}

/** What `s` should come to look like. */
function aims(s: Scout, e: Expression, minds: Minds): Partial<Mien> {
	const { mood, since: t, confidence } = e;
	const off = (bearing: number | undefined) => wrap((bearing ?? s.heading) - s.heading);
	const eye = eyeTo(off(e.bearing));
	const on = {
		...{ eye, fix: 1, lit: 1 },
		turn: t >= ONSET.cock ? clamp(0.3 * eye, -TURN_MOST, TURN_MOST) : 0
	};
	/** The surer, the more of it. */
	const sure = 0.6 + 0.4 * clamp(confidence, 0, 1);
	switch (mood) {
		case 'quiet':
			return s.mind.tends ? {} : { eye: idles(s), fix: 1, groom: grooms(s) ? 1 : 0 };
		case 'uncertain':
			return {
				...on,
				cock: t >= ONSET.cock ? sure : 0,
				loose: t >= ONSET.loose ? sure : 0
			};
		case 'inspecting': {
			const at = thereFor(s, minds.tick(s));
			if (at < 0) return { ...on, lean: 0.55, cock: 0.35, loose: 0.6 };
			const room = minds.room?.(s, e.bearing ?? s.heading) ?? Infinity;
			const free = clamp((room - ROOM.least) / (ROOM.all - ROOM.least), 0, 1);
			// Only at what is before it: its claw does not go out to one side.
			const before = clamp(1.5 - 2 * Math.abs(off(e.bearing)), 0, 1);
			const out = at >= PROBE.out && at < PROBE.back;
			// Out, a little back, and out again.
			const feels = 0.8 + 0.2 * Math.cos(((at - PROBE.out) / 14) * Math.PI);
			return {
				...on,
				lean: at >= PROBE.lean && at < PROBE.up ? 0.4 + 0.6 * free : 0,
				cock: at < PROBE.up ? 0.5 : 0,
				loose: at < PROBE.up ? 0.7 * free : 0,
				probe: out ? feels * free * before : 0
			};
		}
		case 'startled':
			return {
				...on,
				turn: 0,
				recoil: t < START.recoil ? 1 : 0,
				brace: t >= START.brace ? 1 : 0
			};
		case 'wary':
			return { ...on, brace: 0.5 };
		case 'torn': {
			const looksBack = t >= BACK.from && t < BACK.to;
			return {
				...on,
				eye: looksBack ? eyeTo(off(e.other)) : eye,
				cock: t >= ONSET.cock ? 0.6 * sure : 0,
				loose: t >= ONSET.loose ? 0.4 * sure : 0
			};
		}
		case 'lost':
			return looksAbout(t / 60);
	}
}

/** `m` `ms` on, after `s`. `minds` absent for one that something else has altogether; `order`: what it is told, if that shows. */
export function followMien(
	m: Mien,
	s: Scout,
	ms: number,
	minds: Minds | null,
	order: Following | null = null
): void {
	const e = minds?.expression(s) ?? null;
	const has = e && minds ? aims(s, e, minds) : minds && order ? ordered(s, order) : null;
	const to: Mien = has ? { ...NONE, ...has } : NONE;
	for (const part of PARTS) {
		// Its guard comes down slower than it went up.
		const slow = part === 'brace' && to.brace < m.brace ? 3 : 1;
		m[part] += (to[part] - m[part]) * (1 - Math.exp(-ms / (has ? AFTER[part] * slow : LET_GO)));
	}
}

/** How it holds an arm for each (./scoutMoves `Arm`). */
const LOOSE: Arm = { ahead: -0.12, raise: 0.42, over: 0.35, swing: 1.0, open: 0.34, thumb: -0.45 };
const OUT: Arm = { ahead: -0.48, raise: 0.42, over: 0.3, swing: 1.55, open: 0.5, thumb: -0.45 };
const WIPES: Arm = { ahead: -0.25, raise: 0.35, over: 0.4, swing: 1.65, open: 0.6, thumb: -0.1 };
const BRACED: Arm = { ahead: -0.3, raise: 0.3, over: 0.42, swing: 1.5, open: 0.62, thumb: 0 };
/** Its wiping, back and forth: radians, and how often (ms). */
const STROKE = { by: 0.16, everyMs: 280 } as const;

/** Radians and metres, each at its fullest. */
export const HOLDS = {
	cock: 0.15,
	lean: 0.12,
	low: 0.1,
	back: 0.16,
	settle: 0.07,
	tip: 0.1
} as const;

/**
 * What is added to how its body is held, `free` (0 to 1) of it. `side`: 1 for one that strikes
 * with its left. `walks` (0 to 1): its thighs swing close under its shell, so it does less.
 */
export function bodyOf(m: Mien, free: number, side: number, hurt: number, walks: number) {
	const { cock, lean, low, back, settle, tip } = HOLDS;
	const still = (1 - 0.75 * walks) * (1 - 0.6 * hurt * walks);
	return {
		// Cocked, or turned after its eye, the hip on the far side still has to reach the ground.
		up:
			-free *
			still *
			(settle * Math.min(1, 2 * Math.max(m.cock, Math.abs(m.eye) / EYE_MOST)) +
				low * m.brace +
				0.04 * m.lean +
				0.02 * m.groom),
		back: free * (back * m.recoil + 0.05 * m.brace),
		pitch: free * (lean * m.lean - tip * m.recoil + 0.04 * m.groom),
		// A joint turns the other way round from a heading.
		yaw: -free * still * m.turn,
		// Hurt, it hangs the other way, and that is to be seen.
		roll: -free * (0.4 + 0.6 * still) * side * cock * m.cock * (1 - m.brace) * (1 - 0.7 * hurt)
	};
}

/** `held`, how an arm's `key` is on its rounds, with this over it. `spare`: the claw it does not strike with. */
export function armOf(m: Mien, key: keyof Arm, held: number, spare: boolean, ms: number): number {
	const to = (from: number, arm: Arm, k: number) => from + (arm[key] - from) * k;
	let v = held;
	if (spare) {
		v = to(to(v, LOOSE, m.loose), OUT, m.probe);
		v = to(v, WIPES, m.groom);
		if (key === 'swing') v += m.groom * STROKE.by * Math.sin((ms / STROKE.everyMs) * 2 * Math.PI);
	}
	return to(v, BRACED, m.brace);
}

/** How high its claw goes out (m over its feet), and how far to that side of its middle. */
const CLAW = { high: 1.3, side: 0.6 } as const;

/** `Minds.room` in `world`: to the nearest wall or car, before its middle and before either claw. */
export function roomIn({ sight }: Pick<ScoutWorld, 'sight'>): NonNullable<Minds['room']> {
	return ({ position: p }, bearing) => {
		const [sin, cos] = [Math.sin(bearing), Math.cos(bearing)];
		return Math.min(
			...[-CLAW.side, 0, CLAW.side].map((by) => {
				const from: Vec3 = { x: p.x + cos * by, y: p.y + CLAW.high, z: p.z - sin * by };
				const to = { ...from, x: from.x + sin * ROOM.all, z: from.z + cos * ROOM.all };
				const hit = ray(sight.occluders, from, to, 'enemyRound');
				return hit ? Math.hypot(hit.point.x - from.x, hit.point.z - from.z) : Infinity;
			})
		);
	};
}
