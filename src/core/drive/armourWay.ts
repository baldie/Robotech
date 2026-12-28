/**
 * What stands in the way of the Cyclone armour's missiles, of its look for whom
 * to send them after, and of their blasts (#3543).
 *
 * Out of doors that is the city's one box set (../world/occlusion), where a
 * building is its shut shell. Where a line meets a shell at an opening, or
 * starts within one, it goes on through the rooms as a round of the armour's gun
 * does (../onfoot/blaster `traceBeam`): in at a home's open doorway or a window
 * that is gone, and no further than the wall, floor or cupboard behind it.
 */
import { add, length, scale, sub, type Vec3 } from '../math';
import { brokenSet, occludersOf, streetWorld, type Run, type RunRules } from '../run';
import { LAYER } from '../world/layers';
import { inside, ray, type Use } from '../world/occlusion';

/** How far along unit `dir` from `from` (m) something stops `use`, or null with nothing within `max`. */
export type Way = (from: Vec3, dir: Vec3, max: number, use: Use) => number | null;

/** Its line through the rooms starts this far (m) short of the shell it goes in at. */
const SHORT = 0.5;
/** It is looked for this much further (m): a window's glass stands a little behind its wall's face. */
const GLASS = 0.1;
/** And it ends this far (m) short of what it met in there, so a blast there is on this side of it. */
const CLEAR = 0.05;

/** The way there is for the armour's missiles in `run`. */
export function missileWay(run: Run, rules: RunRules): Way {
	const occluders = occludersOf(rules);
	if (!occluders) return () => null;
	const { foot: kit, windows } = rules;
	const broken = run.broken?.length ? brokenSet(run.broken) : null;
	const world = kit && windows ? streetWorld(run, rules) : null;
	return (from, dir, max, use) => {
		const within = !!world && inside(occluders, from, use);
		const to = add(from, scale(dir, max));
		const hit = within ? null : ray(occluders, from, to, use);
		if (!within) {
			if (!hit) return null;
			const { entry, point, distance } = hit;
			const box = entry && entry.layers & LAYER.BUILDING ? entry.box : null;
			if (!world || !box) return distance;
			// The rooms have the hole in a hurt home's roof, and whole ones their lid.
			const onTop = point.y > box.center.y + box.half.y - 1e-3;
			if (!onTop && !kit!.code.opensAt(windows!, broken, from, dir, distance)) return distance;
		}
		const start = Math.max(0, (hit?.distance ?? 0) - SHORT);
		const o = add(from, scale(dir, start));
		const left = max - start;
		const met = kit!.code.traceBeam(o, dir, left + GLASS, world!, windows!, broken, []);
		const far = length(sub(met.at, o));
		return met.lands === 'none' || far > left ? null : start + Math.max(0, far - CLEAR);
	};
}
