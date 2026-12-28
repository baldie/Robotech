/**
 * Protoculture that comes to you (#3436). David: "When they're close to one -
 * it flies to the player", and of what the Scouts leave: "As the player is
 * close enough I want them to magnetically collect (straight into fuel tank if
 * riding). When maxed out you don't pickup anymore."
 *
 * On foot it goes on the pilot's belt, in the saddle or in armour into the
 * tank. What only part fits leaves the rest on the ground as droplets: loose
 * beads of it, which a dead Invid leaves too. They are nobody's bait
 * (./feel has none of them), and never mend anything.
 *
 * What is here is what there is and how much; ./pickupStep moves it about.
 * Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), not yet seen by David.
 */
import { seeded } from '../breach/random';
import { HAND } from '../hand/hand';
import type { Vec3 } from '../math';
import { CELLS } from './cellTuning';

export const PICKUP = {
	/** Canisters the belt holds; droplets go in the same. */
	cans: 3,
	/** How near one is before it flies to a pilot on foot, and to one riding (m); and how far over or under them. */
	foot: 2.6,
	ride: 4.2,
	level: 2.5,
	/** How long it is on its way (ms). */
	flyMs: 260,
	/** A canister wants room for this many of its ticks, or it stays shut where it lies. A droplet wants room for itself. */
	room: 1,
	/** The most one droplet is worth, in ticks. */
	bead: 1 / 3,
	/** Run dry, the engine catches again with this much in the tank: a Scout's worth, never one droplet. */
	catches: 0.3,
	/** A droplet lies as long as a dropped item does, and blinks as one before it goes (#924); it bursts out for `popMs`. */
	lastMs: HAND.homeMs,
	popMs: 350,
	/** What a Scout leaves: so many ticks, in so many droplets, this far from its middle (m), out from under it. */
	scout: 1 / 3,
	scoutBeads: 3,
	scoutOff: 2.4
} as const;

/** A loose bead of it on the ground. */
export interface Droplet {
	readonly at: Vec3;
	/** Where it burst out from, for the eye. */
	readonly from: Vec3;
	/** What it is worth, in ticks of the tank. */
	readonly ticks: number;
	/** The run's clock (ms) as it came. */
	readonly downAt: number;
}

/** A canister or a droplet on its way to the pilot. */
export interface Flying {
	/** Where it lay, where it is, and where that was a step back. */
	readonly from: Vec3;
	readonly at: Vec3;
	readonly before: Vec3;
	readonly ticks: number;
	/** The run's clock (ms) as it left the ground. */
	readonly since: number;
	/** The droplet it was, by when it came; absent for a canister. */
	readonly downAt?: number;
}

/** The most the belt holds, in ticks. */
export const BELT = PICKUP.cans * CELLS.cell;

/** `ticks` of it as loose droplets, none worth more than the most one is. */
export function beadsOf(ticks: number): number[] {
	if (ticks < 1e-6) return [];
	const n = Math.ceil(ticks / PICKUP.bead - 1e-6);
	return Array.from({ length: n }, () => ticks / n);
}

/** Whether what lies there has room to be taken, with `room` ticks free. */
export const fits = (ticks: number, can: boolean, room: number): boolean =>
	room >= (can ? PICKUP.room : ticks) - 1e-6;

/** Whether a droplet has lain its time. */
export const spent = (d: Droplet, clock: number): boolean => clock - d.downAt >= PICKUP.lastMs;

/** The rings round a spot its droplets may come to rest on (m), nearest first, and how many places on each. */
const RINGS = [0.55, 1, 1.7, 2.6, 4, 6, 8.5] as const;
const PLACES = 9;

/**
 * Where `n` droplets come to rest round `about`, `clear` m from it or more: the
 * nearest places `open` gives a floor for, spread round it. As many as there is
 * room for, over again.
 */
export function strewn(
	about: Vec3,
	n: number,
	open: (x: number, z: number) => Vec3 | null,
	clear = 0
): Vec3[] {
	const turn = seeded(
		(Math.round(about.x * 64) * 73_856_093) ^ (Math.round(about.z * 64) * 19_349_663)
	);
	const from = turn() * Math.PI * 2;
	const out: Vec3[] = [];
	for (const r of RINGS.filter((ring) => ring >= clear)) {
		for (let k = 0; k < PLACES && out.length < n; k++) {
			// Every fourth place, so the first few are well apart.
			const a = from + ((k * 4) % PLACES) * ((2 * Math.PI) / PLACES);
			const far = r * (0.85 + 0.3 * turn());
			const spot = open(about.x + Math.cos(a) * far, about.z + Math.sin(a) * far);
			if (spot) out.push(spot);
		}
		if (out.length >= n) break;
	}
	if (!out.length) out.push(about);
	return Array.from({ length: n }, (_, k) => out[k % out.length]!);
}
