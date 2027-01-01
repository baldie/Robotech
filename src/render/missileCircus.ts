// The Itano circus of the Cyclone armour's missiles (#4088): fanning out of the panels it opens,
// curling over and past one another, and closing on what each is after.
//
// Only how they are drawn: core flies them as it always has, so they hit what they hit, when they
// hit it. Each is drawn off to one side of where core has it, on a ring that swells as it leaves
// and closes as it nears its foe, and goes round that ring as it flies. By the time it bursts it
// is where core says. A missile with nothing to home on goes wide by less, as it may meet a wall.
// `?armoursalvo=off` (./city/armourSalvo) draws them where core has them.
import type { Missile } from '../core/missile/missile';
import { clamp, smoothstep, type Vec3 } from '../core/math';

/** Guesses (Taste.md), not yet seen by David. Metres and ms. */
export const CIRCUS = {
	/** From where core launches it to the housing it is drawn leaving: up, and back; and the ms that takes to go. */
	housing: { up: 0.3, back: 0.3, goneBy: 160 },
	/** The ring's radius at its widest, the least of it any missile has, and what one homing on nothing has. */
	wide: 3.3,
	least: 0.6,
	loose: 0.3,
	/** It swells over this long, and closes as its foe goes from so far to so near. */
	swells: [40, 380],
	closes: [18, 4],
	/** Turns a second round the ring: the slowest and the fastest. */
	turns: [0.75, 1.25],
	/** A tighter curl on top: its radius against the ring's, and its turns a second. */
	curl: { share: 0.2, turns: 2.6 },
	/** How far the ring's middle is over the way it flies, and how far under it the ring may reach, in its radii. */
	over: 0.4,
	under: 0.25,
	/** A radius changes no faster than this (m/s): a foe that dies on the way never makes one jump. */
	rate: 40
} as const;

/** Evenly scattered 0..1 by slot: no two of a salvo alike. */
const spread = (slot: number, by: number): number => ((((slot + 1) * by) % 1) + 1) % 1;

/** How wide the ring is `age` ms in, its foe `far` metres off; null for none. */
export function ringAt(slot: number, age: number, far: number | null): number {
	const { wide, least, loose, swells, closes } = CIRCUS;
	const own = wide * (least + (1 - least) * spread(slot, 0.618034));
	const out = smoothstep(swells[0], swells[1], age);
	return own * out * (far === null ? loose : smoothstep(closes[1], closes[0], far));
}

/** Where on a ring `radius` wide it is `age` ms in: `right` across the way it was sent, and `up`. */
export function onRing(slot: number, age: number, radius: number): { right: number; up: number } {
	const { turns, curl, over, under } = CIRCUS;
	// Core sends them from its left and its right in turn: each goes out its own side and over the top.
	const side = slot % 2 ? 1 : -1;
	const t = age / 1000;
	const rate = turns[0] + (turns[1] - turns[0]) * spread(slot, 0.754878);
	const round = 2 * Math.PI * (rate * t + 0.22 * spread(slot, 0.56984)) - 0.5;
	const small = 2 * Math.PI * (curl.turns * t + spread(slot, 0.35));
	const right = side * (Math.cos(round) + curl.share * Math.cos(small));
	const up = over + (1 - over) * Math.sin(round) + curl.share * Math.sin(small);
	return { right: right * radius, up: Math.max(-under, up) * radius };
}

export function createCircus() {
	/** Each slot's launch, as its `gen`, and how wide its ring is now. */
	const slots: { gen: number; radius: number }[] = [];
	return {
		/** Moves `tip`, where slot `slot`'s missile `m` is drawn, off to where it curls; `foe` is where the one it homes on is. */
		bend(
			tip: { x: number; y: number; z: number },
			slot: number,
			m: Missile,
			alpha: number,
			dtMs: number,
			foe: Vec3 | null
		): void {
			const s = (slots[slot] ??= { gen: -1, radius: 0 });
			if (s.gen !== m.gen) {
				s.gen = m.gen;
				s.radius = 0;
			}
			const age = Math.max(0, m.age - (1 - alpha) * (1000 / 60));
			const far = foe && Math.hypot(foe.x - tip.x, foe.y - tip.y, foe.z - tip.z);
			const most = (CIRCUS.rate * dtMs) / 1000;
			s.radius += clamp(ringAt(slot, age, far) - s.radius, -most, most);
			const flat = Math.hypot(m.course.x, m.course.z);
			// Sent straight up or down, it has no right of its own.
			const [ahead, across] = flat > 1e-3 ? [m.course.x / flat, m.course.z / flat] : [0, 1];
			const { right, up } = onRing(slot, age, s.radius);
			const { housing } = CIRCUS;
			const near = 1 - smoothstep(0, housing.goneBy, age);
			tip.x += across * right - ahead * housing.back * near;
			tip.z += -ahead * right - across * housing.back * near;
			tip.y += up + housing.up * near;
		}
	};
}
