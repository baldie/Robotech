/**
 * The deep sand under the storm (#3445): in the outermost stretch the ground
 * goes soft, so the way out ends in a slog and not at a fence. It takes the
 * speed off whatever is going fast, never all of it: from a standstill in the
 * deepest of it one still pulls away, and riding back toward town gives it all
 * back, since how soft it is hangs on the place alone.
 *
 * Read as a step begins (`mired`, as a Flower of Life's vines are, ./flowerStep)
 * and by the page, which draws a rider sunk in it (`sinkAt`) and has their
 * engine labour (core/audio/cycloneEngine).
 *
 * Engine-free, nothing random, no state of its own. Every number is a guess
 * (taste:pacing), not yet seen by David.
 */
import { CYCLONE_FLAT_OUT, standsArmoured, type Drive } from '../drive';
import { STEP_MS } from '../loop';
import { clamp } from '../math';
import type { FootIntent, Pilot } from '../onfoot/pilot';
import { weather } from './storm';
import { STORM } from './stormRing';

export const SOFT = {
	/** Where it begins (m, ./storm `stormOut`): the dust has already closed in a little. It is deepest where nothing is seen. */
	from: 850,
	/** The Cyclone is held to this in the deepest of it (m/s), and a little over it under full throttle. */
	slowest: 5,
	/** What it has over that dies away by this much of itself a second. */
	drag: 8,
	/** ...but no harder than this (m/s²), its engine pulling against it with 22: down off a dune's hop it digs in, it does not stop dead. */
	bite: 56,
	/** On one's own feet, the armour's too, a stride is worth this share of itself in the deepest. */
	stride: 0.55,
	/** How far one sinks there (m): under the Cyclone's axles. */
	sink: 0.22
} as const;

/** This high over the sand (m), nothing of it is sunk in. */
const CLEAR_OF_IT = 0.5;

/** 0-1: how deep the sand is at (x, z). */
export const bogAt = (x: number, z: number): number =>
	clamp((weather(x, z) - SOFT.from) / (STORM.blind - SOFT.from), 0, 1);

/** How far down (m) somebody at `at` is drawn, their feet or their wheels on the ground there. */
export const sinkAt = (at: {
	readonly x: number;
	readonly y: number;
	readonly z: number;
}): number => SOFT.sink * bogAt(at.x, at.z) * clamp(1 - at.y / CLEAR_OF_IT, 0, 1);

/** The most a Cyclone keeps where the sand is `bog` deep (m/s): falling so that one ridden in flat out slows evenly all the way. */
const mostAt = (bog: number): number =>
	Math.sqrt(CYCLONE_FLAT_OUT ** 2 + (SOFT.slowest ** 2 - CYCLONE_FLAT_OUT ** 2) * bog);

function dragged(d: Drive, most: number): Drive {
	const v = Math.hypot(d.vx, d.vz);
	if (v <= most) return d;
	const dt = STEP_MS / 1000;
	const slowed = Math.max(most + (v - most) * Math.exp(-SOFT.drag * dt), v - SOFT.bite * dt);
	const k = slowed / v;
	return { ...d, vx: d.vx * k, vz: d.vz * k };
}

/** The pilot in the soft sand, as a step begins: what they ride dragged, or their own stride worth less. Null on firm ground, or off it. */
export function mired<R extends { readonly drive?: Drive | null; readonly foot?: Pilot | null }>(
	run: R,
	intent: FootIntent | null
): { readonly run: R; readonly intent: FootIntent | null } | null {
	const { drive, foot } = run;
	const at = drive ?? foot?.position;
	// Another's to drive (#2490): it is slowed in their step.
	if (!at || drive?.drivenBy !== undefined) return null;
	const bog = bogAt(at.x, at.z);
	if (!bog || (drive ? drive.air : !foot!.grounded)) return null;
	if (drive && !standsArmoured(drive))
		return { run: { ...run, drive: dragged(drive, mostAt(bog)) }, intent };
	if (!intent) return null;
	const forward = clamp(intent.forward, -1, 1);
	const right = clamp(intent.right, -1, 1);
	// A diagonal is no faster than straight on, before the share is taken.
	const by = (1 - (1 - SOFT.stride) * bog) / Math.max(1, Math.hypot(forward, right));
	return { run, intent: { ...intent, forward: forward * by, right: right * by } };
}
