/**
 * The U.N. Spacy hangar's walls dressed (#1489). David, from play in the hall
 * (2026-12-14): "add more of the pipes and such to the inside walls of the
 * bunker". Bare, the hall's walls were grey panels and one blue band. Here the
 * `bunkerdress` kit (#1214's EH98 Utilities & Grime and Kitbash pieces, which
 * dressed the depot bunker's room as a warship room) runs along every one of
 * its four walls, placed large for a hall Destroids stand in, at several
 * heights, from the floor up:
 *
 *  - junction boxes (a breaker panel, a cabinet or a meter box) and low vents
 *    over the hazard band;
 *  - a conduit (the M pipe) at about 7 m, under the blue band, a gate valve on
 *    it part way;
 *  - wall lamps over the band;
 *  - high vents, and the main pipe (L) at 17 m, clamped to the wall;
 *  - a cable tray with its cables under the ceiling.
 *
 * Nothing here is solid: every piece stands at most `deep` off its wall, as
 * the hold's wall relief (core/city/holdJoin) is. Engine-free and seeded from
 * the hangar's own building, so the same hangar is dressed the same way every
 * run; render/city/spacyHangarView draws the placements.
 *
 * Every height, size and spacing is a guess (silhouettes, pacing), not yet
 * seen by David (Taste.md).
 */
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import { packPose, type BunkerDressItem, type ItemRef } from './kits';
import type { SpacyHangar } from './spacyHangar';
import type { XZ } from './stairFrame';

/** Metres (heights over the hall's floor), triangles. Guesses, not yet seen by David. */
export const SPACY_DRESS = {
	/**
	 * Triangles the whole dressing at most (the bunker room's is 10,000, and the
	 * hall's walls are forty times its walls); a phone's, without the cables, the
	 * clamps and the valves.
	 */
	budget: 55_000,
	lowPowerBudget: 38_000,
	/** At least this many pieces on each wall (the test's floor). */
	leastPerWall: 24,
	/** Kept clear of each corner. */
	corner: 3,
	/** Nothing stands further off its wall than this. */
	deep: 2.5,
	/** Wall items stand this far off the wall's face: never in its plane. */
	gap: 0.06,
	/** The main pipe (L, 0.4 m in the pack): its scale, axis height and off the wall; a clamp every `clampEvery` lengths. */
	main: { scale: 4, y: 17, off: 2, clampEvery: 2 },
	/** The conduit (M): its scale, axis height and off the wall. */
	conduit: { scale: 3, y: 6.8, off: 0.8 },
	/** The cable tray: its scale, under the ceiling by `below`, off the wall; its cables only along the long walls. */
	tray: { scale: 4, below: 2.1, off: 1.8 },
	/** A 2 m straight drawn at most this much longer along its run. */
	stretch: 1.25,
	/** The slots along a wall for its boxes, vents and lamps, this far apart. */
	pitch: 10,
	/** Junction boxes: their scale and foot. */
	box: { scale: 4, foot: 1.5 },
	/** Vents (Kitbash panels stood up): their scale, and the middles of the low and the high row. */
	vent: { scale: 4, low: 3.8, high: 13.6 },
	/** Wall lamps: their scale and height, over the blue band. */
	lamp: { scale: 6, y: 10.6 }
} as const;

/** One piece on a wall: which wall (0 to 3 round the hall), how far along it (of `length`), and the placement. */
export interface WallPiece {
	readonly wall: number;
	readonly s: number;
	readonly length: number;
	readonly placement: Placement;
}

const ref = (item: BunkerDressItem): ItemRef => `bunkerdress/${item}`;

/** The pieces the pack lays along their own +x and the plane each is its own mirror across (core/city/bunkerDress). */
const ANCHORED: Partial<Record<BunkerDressItem, 'y' | 'z'>> = {
	'pipe-m-200': 'z',
	'valve-m-gate': 'z',
	'pipe-l-200': 'z',
	tray: 'z',
	'tray-cables': 'z'
};

/** The yaw that turns a piece's +z onto a plan direction (core/city/dressing Placement). */
const yawTo = (d: XZ) => Math.atan2(d[0], d[1]);
/** The yaw that turns a piece's +x onto a plan direction: a run's way. */
const yawAlong = (d: XZ) => Math.atan2(-d[1], d[0]);

/** The hangar's own stream: its building's, apart from every other draw. */
export function spacyDressSeed(h: SpacyHangar): number {
	return (Math.imul(h.building + 1, 0x9e3779b1) ^ 1489) >>> 0;
}

/** Left out on a phone (#1489): the heaviest small pieces, never a run. */
const RICH: ReadonlySet<BunkerDressItem> = new Set(['tray-cables', 'pipe-l-clamp', 'valve-m-gate']);

/** Every piece on the hall's walls (#1489), in the world's frame; `lowPower` leaves out the cables, clamps and valves. */
export function spacyDress(h: SpacyHangar, lowPower = false): WallPiece[] {
	const t = SPACY_DRESS;
	const r = h.hall;
	const f = h.floor;
	const rnd = seeded(spacyDressSeed(h));
	// The four walls, round the hall: a start corner, the way along, the way into the hall.
	const walls: { a: XZ; along: XZ; into: XZ; length: number }[] = [
		{ a: [r.x0, r.z0], along: [1, 0], into: [0, 1], length: r.x1 - r.x0 },
		{ a: [r.x1, r.z0], along: [0, 1], into: [-1, 0], length: r.z1 - r.z0 },
		{ a: [r.x1, r.z1], along: [-1, 0], into: [0, -1], length: r.x1 - r.x0 },
		{ a: [r.x0, r.z1], along: [0, -1], into: [1, 0], length: r.z1 - r.z0 }
	];
	const out: WallPiece[] = [];
	walls.forEach((w, wall) => {
		const put = (
			item: BunkerDressItem,
			s: number,
			off: number,
			y: number,
			yaw: number,
			scale: number,
			extra: Partial<Placement> = {}
		) => {
			const x = w.a[0] + w.along[0] * s + w.into[0] * off;
			const z = w.a[1] + w.along[1] * s + w.into[1] * off;
			let p: Placement = { item: ref(item), x, y, z, yaw, scale, prop: -1, ...extra };
			if (lowPower && RICH.has(item)) return;
			const mirror = ANCHORED[item];
			if (mirror) {
				const pose = packPose(yaw, p.tip ?? 0, mirror);
				p = { ...p, yaw: pose.yaw, tip: pose.tip };
				if (!pose.tip) delete (p as { tip?: number }).tip;
			}
			out.push({ wall, s, length: w.length, placement: p });
		};
		const facing = yawTo(w.into);
		const runYaw = yawAlong(w.along);
		const s0 = t.corner,
			s1 = w.length - t.corner;
		// A run of 2 m straights from s0 to s1, stretched to fit; `each` gets each one's start.
		const run = (
			item: BunkerDressItem,
			scale: number,
			off: number,
			y: number,
			each?: (s: number, k: number, len: number) => void
		) => {
			const piece = 2 * scale;
			const n = Math.max(1, Math.ceil((s1 - s0) / (piece * t.stretch) - 1e-9));
			const len = (s1 - s0) / n;
			for (let k = 0; k < n; k++) {
				const s = s0 + len * k;
				put(item, s, off, y, runYaw, scale, { stretch: len / piece });
				each?.(s, k, len);
			}
			return n;
		};
		// ---- The main pipe, high, clamped to the wall.
		const M = t.main;
		run('pipe-l-200', M.scale, M.off, f + M.y, (s, k, len) => {
			if (k % M.clampEvery === 1) put('pipe-l-clamp', s + len / 2, M.off, f + M.y, facing, M.scale);
		});
		// ---- The conduit under the band, a gate valve in it part way.
		const C = t.conduit;
		const valveAt = 1 + Math.floor(rnd() * 2);
		run('pipe-m-200', C.scale, C.off, f + C.y, (s, k, len) => {
			if (k === valveAt) put('valve-m-gate', s + len / 2, C.off, f + C.y, runYaw, C.scale);
		});
		// ---- The cable tray under the ceiling, its cables in it.
		const T = t.tray;
		const ty = h.ceiling - T.below;
		const long = w.length >= Math.max(r.x1 - r.x0, r.z1 - r.z0) - 1e-6;
		run('tray', T.scale, T.off, ty, (s, _k, len) => {
			if (long) put('tray-cables', s, T.off, ty, runYaw, T.scale, { stretch: len / (2 * T.scale) });
		});
		// ---- The slots: junction boxes and low vents, lamps, high vents, by turns.
		const slots = Math.max(3, Math.floor((s1 - s0) / t.pitch));
		const step = (s1 - s0) / slots;
		const turn = rnd() < 0.5 ? 0 : 1;
		const upright = { tip: Math.PI / 2 };
		for (let k = 0; k < slots; k++) {
			const s = s0 + step * (k + 0.5);
			if ((k + turn) % 2 === 0) {
				const pick = rnd();
				const box: BunkerDressItem =
					pick < 0.25 ? 'breaker-panel' : pick < 0.65 ? 'cabinet' : 'meter-box';
				put(box, s, t.gap, f + t.box.foot, facing, t.box.scale);
				put('panel-vented', s, t.gap, f + t.vent.high, facing, t.vent.scale, upright);
			} else {
				put('panel-vented', s, t.gap, f + t.vent.low, facing, t.vent.scale, upright);
				put('wall-lamp', s, t.gap, f + t.lamp.y, facing, t.lamp.scale);
			}
		}
	});
	return out;
}
