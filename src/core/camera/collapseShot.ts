/**
 * The collapse shot's camera (#1518, David 2026-12-14: "when the building
 * you're in comes down, show it from outside coming down and the MIA").
 *
 * Killed by the building they were in coming down (core/death `collapseShotOf`),
 * the camera leaves the interior and watches the whole building from the
 * street: a steady wide shot, far enough out to see its full height, from a
 * low eye looking up a little, the way a news camera would. The side is the
 * one with the clearest view: of a ring of directions round the building, the
 * stand whose sight lines to the building pass no other building, nearest the
 * distance that frames it whole.
 *
 * Every stand is outside every building (with a pad) and keeps the lens's
 * clearance inside the hold (core/camera/hull, `HOLD_CLEARANCE.craft`), so
 * the eye never starts in another building, behind a wall, or out in space.
 *
 * A pure function of the layout and the building: the same eye for the whole
 * shot, which is a `view` thing (it reads the MIA's building, never changes
 * the run). Engine-free; main.ts reads it, once per death.
 */
import type { ChaseView } from './chase';
import { HOLD_CLEARANCE, type HullVolume } from './hull';
import type { CityLayout, Part } from '../city/layout';
import { CAMERA_FOV } from '../sdf1';
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';

/** The shot's tuning: taste guesses, not yet seen by David (Taste.md, pacing #1518). */
export const COLLAPSE_CAM = {
	/**
	 * The eye over the building's ground, metres: low, looking up, but over
	 * the lens's clearance off the street (HOLD_CLEARANCE.craft, 4.3 m), so
	 * the near plane never slices it.
	 */
	eyeHeight: 5,
	/** It looks at this share of the building's height (from its ground): up a little, framing it all. */
	aim: 0.45,
	/** The building's corners stay inside this share of the half-frame: room round it. */
	fill: 0.85,
	/** Directions round the building tried, evenly spaced. */
	directions: 16,
	/**
	 * The lens, the city's own (1) first, then wider (ChaseView `zoom`: the
	 * field of view over it) where a narrow street frames no clear stand whole.
	 */
	zooms: [1, 0.8, 0.65],
	/** Metres off the building's nearest wall at the least, and its middle at the most. */
	nearest: 18,
	farthest: 520,
	/** Metres past the framing distance still tried, for a clearer line. */
	beyond: 90,
	/** Metres between the distances tried along a direction. */
	stride: 6,
	/** Metres the eye keeps off any other building's walls, or a tree's crown. */
	pad: 3,
	/** A street tree's crown as a box: `radius` m round it (by its size), from `from` m up to `over` its height. */
	tree: { radius: 4, from: 1.5, over: 1.3 }
} as const;

/** A shot: the eye and what it looks at, and whether the whole building fits in frame from there. */
export type CollapseView = ChaseView & { readonly whole: boolean };

interface Solid {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
}

const solidOf = (p: Part): Solid => p;

/** Whether `p` is inside `s` grown by `pad` on every side. */
function inside(s: Solid, p: Vec3, pad: number): boolean {
	return (
		p.x > s.x0 - pad &&
		p.x < s.x1 + pad &&
		p.y > s.y0 - pad &&
		p.y < s.y1 + pad &&
		p.z > s.z0 - pad &&
		p.z < s.z1 + pad
	);
}

/** Whether the segment `a`-`b` passes through the box `s` (slabs). */
function crosses(s: Solid, a: Vec3, b: Vec3): boolean {
	let lo = 0;
	let hi = 1;
	for (const k of ['x', 'y', 'z'] as const) {
		const d = b[k] - a[k];
		const min = s[`${k}0`];
		const max = s[`${k}1`];
		if (Math.abs(d) < 1e-9) {
			if (a[k] < min || a[k] > max) return false;
			continue;
		}
		let t0 = (min - a[k]) / d;
		let t1 = (max - a[k]) / d;
		if (t0 > t1) [t0, t1] = [t1, t0];
		lo = Math.max(lo, t0);
		hi = Math.min(hi, t1);
		if (lo > hi) return false;
	}
	return true;
}

/** Where `p` lands on screen from `eye` looking at `target`, as tangents; null behind the eye. */
function onScreen(eye: Vec3, target: Vec3, p: Vec3): { x: number; y: number } | null {
	const fx = target.x - eye.x;
	const fy = target.y - eye.y;
	const fz = target.z - eye.z;
	const fn = Math.hypot(fx, fy, fz);
	const f = { x: fx / fn, y: fy / fn, z: fz / fn };
	const rn = Math.hypot(f.z, f.x);
	const r = { x: f.z / rn, y: 0, z: -f.x / rn };
	const u = { x: f.y * r.z - f.z * r.y, y: f.z * r.x - f.x * r.z, z: f.x * r.y - f.y * r.x };
	const d = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
	const z = d.x * f.x + d.y * f.y + d.z * f.z;
	if (z <= 1e-6) return null;
	return {
		x: (d.x * r.x + d.y * r.y + d.z * r.z) / z,
		y: (d.x * u.x + d.y * u.y + d.z * u.z) / z
	};
}

/**
 * The eye that watches building `id` come down, or null for no such building.
 * `volume`: the hold, whose clearance every stand keeps. `fov` is the narrower
 * side's field of view (radians), used on both sides so any screen frames it.
 */
export function collapseShot(
	layout: CityLayout,
	id: number,
	volume: HullVolume,
	fov: number = CAMERA_FOV,
	clearance: number = HOLD_CLEARANCE.craft
): CollapseView | null {
	const b = layout.buildings[id];
	if (!b || b.parts.length === 0) return null;
	const t = COLLAPSE_CAM;
	const x0 = Math.min(...b.parts.map((p) => p.x0));
	const x1 = Math.max(...b.parts.map((p) => p.x1));
	const z0 = Math.min(...b.parts.map((p) => p.z0));
	const z1 = Math.max(...b.parts.map((p) => p.z1));
	const ground = Math.min(...b.parts.map((p) => p.y0));
	const top = Math.max(...b.parts.map((p) => p.y1));
	const cx = (x0 + x1) / 2;
	const cz = (z0 + z1) / 2;
	const reach = Math.hypot(x1 - x0, z1 - z0) / 2;
	const target = { x: cx, y: ground + (top - ground) * t.aim, z: cz };
	const corners: Vec3[] = [];
	for (const x of [x0, x1])
		for (const z of [z0, z1]) for (const y of [ground, top]) corners.push({ x, y, z });
	// The points the eye must see: the middle up its height, and each wall's top and foot middles.
	const sights: Vec3[] = [
		{ x: cx, y: ground + 1, z: cz },
		{ x: cx, y: (ground + top) / 2, z: cz },
		{ x: cx, y: top, z: cz }
	];
	// Its walls' middles, half way up and at the top: a tree's crown before one wall shows here.
	for (const y of [(ground + top) / 2, top]) {
		sights.push({ x: x0, y, z: cz }, { x: x1, y, z: cz }, { x: cx, y, z: z0 }, { x: cx, y, z: z1 });
	}
	// What could stand in the way: every other building's parts near enough to matter,
	// and the street trees' crowns, planted or in planters (a box round each, `tree`).
	const near = t.farthest + reach;
	const others: Solid[] = [];
	layout.buildings.forEach((o, i) => {
		if (i === id) return;
		for (const p of o.parts)
			if (Math.abs((p.x0 + p.x1) / 2 - cx) < near && Math.abs((p.z0 + p.z1) / 2 - cz) < near)
				others.push(solidOf(p));
	});
	for (const p of layout.props) {
		if (
			(p.kind !== 'tree' && p.kind !== 'planter') ||
			Math.abs(p.x - cx) > near ||
			Math.abs(p.z - cz) > near
		)
			continue;
		const r = t.tree.radius * p.size;
		others.push({
			x0: p.x - r,
			x1: p.x + r,
			z0: p.z - r,
			z1: p.z + r,
			y0: p.y + t.tree.from,
			y1: p.y + p.height * t.tree.over
		});
	}
	const fitsIn = (eye: Vec3, half: number) =>
		corners.every((c) => {
			const s = onScreen(eye, target, c);
			return !!s && Math.abs(s.x) <= half && Math.abs(s.y) <= half;
		});
	// Its middle at its foot, half way up and at its top: in frame from any stand taken.
	const spine = [ground, (ground + top) / 2, top].map((y) => ({ x: cx, y, z: cz }));
	interface Stand {
		eye: Vec3;
		seen: number;
		whole: boolean;
		off: number;
		zoom: number;
	}
	/** What a stand is worth: its clear sight lines, framing it whole worth two more. */
	const worth = (a: Stand) => a.seen + (a.whole ? 2 : 0);
	const better = (a: Stand, b: Stand | null) =>
		!b || worth(a) > worth(b) || (worth(a) === worth(b) && a.off < b.off);
	/** The best stand with the lens at `zoom` (under 1: wider). */
	const standAt = (zoom: number): Stand | null => {
		const edgeOn = Math.tan(fov / zoom / 2);
		// The framing it is placed for, with room round it; and every corner at least on screen.
		const roomy = edgeOn * t.fill;
		const inFrame = (eye: Vec3) =>
			spine.every((c) => {
				const s = onScreen(eye, target, c);
				return !!s && Math.abs(s.x) <= edgeOn && Math.abs(s.y) <= edgeOn;
			});
		let best: Stand | null = null;
		for (let k = 0; k < t.directions; k++) {
			const a = (2 * Math.PI * k) / t.directions;
			const dx = Math.sin(a);
			const dz = Math.cos(a);
			// From the middle out to the footprint's edge along this direction.
			const edge = Math.min(
				Math.abs(dx) > 1e-9 ? (x1 - x0) / 2 / Math.abs(dx) : Infinity,
				Math.abs(dz) > 1e-9 ? (z1 - z0) / 2 / Math.abs(dz) : Infinity
			);
			// Only what stands in this direction's strip can be in the way, or be stood in.
			const strip = others.filter((o) => {
				const ox = (o.x0 + o.x1) / 2 - cx;
				const oz = (o.z0 + o.z1) / 2 - cz;
				const along = ox * dx + oz * dz;
				const across = Math.abs(ox * dz - oz * dx);
				const r = Math.hypot(o.x1 - o.x0, o.z1 - o.z0) / 2 + t.pad;
				return along > -reach - r && along < t.farthest + r && across < reach + r;
			});
			let fitAt: number | null = null;
			for (let d = edge + t.nearest; d <= t.farthest; d += t.stride) {
				const eye = { x: cx + dx * d, y: ground + t.eyeHeight, z: cz + dz * d };
				if (fitAt === null && fitsIn(eye, roomy)) fitAt = d;
				if (!inFrame(eye)) continue;
				if (strip.some((s) => inside(s, eye, t.pad))) continue;
				if (volume.depth(eye) < clearance) continue;
				const seen = sights.filter((p) => !strip.some((s) => crosses(s, eye, p))).length;
				const whole = fitsIn(eye, edgeOn);
				// Nearest the distance that frames it with room: closer cuts it off, farther puts more street in the way.
				const off = Math.abs(d - (fitAt ?? d + t.farthest));
				const stand = { eye, seen, whole, off, zoom };
				if (better(stand, best)) best = stand;
				// Clear and whole past the framing distance, or well past it: farther out is only worse.
				if (fitAt !== null && d >= fitAt && whole && seen === sights.length) break;
				if (fitAt !== null && d > fitAt + t.beyond) break;
			}
		}
		return best;
	};
	// The city's own lens first; in a narrow street, where no clear stand frames it whole, a wider one.
	let best: Stand | null = null;
	for (const zoom of t.zooms) {
		const stand = standAt(zoom);
		if (stand && (!best || better(stand, best))) best = stand;
		if (best && best.whole && best.seen === sights.length) break;
	}
	if (!best) return null;
	const look = { x: target.x - best.eye.x, y: target.y - best.eye.y, z: target.z - best.eye.z };
	return {
		eye: best.eye,
		target,
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: lookRotation(look),
		...(best.zoom !== 1 ? { zoom: best.zoom } : {}),
		whole: best.whole
	};
}
