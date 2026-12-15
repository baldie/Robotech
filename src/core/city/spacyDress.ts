/**
 * The U.N. Spacy hangar's walls dressed (#1489). David, from play in the hall
 * (2026-12-14): "add more of the pipes and such to the inside walls of the
 * bunker". Bare, the hall's walls were grey panels and one blue band. Here the
 * `bunkerdress` kit (#1214's EH98 Utilities & Grime and Kitbash pieces, which
 * dressed the depot bunker's room as a warship room) runs along every one of
 * its four walls, placed large for a hall Destroids stand in, at several
 * heights, from the floor up:
 *
 *  - low vents over the hazard band; junction boxes (a breaker panel, a
 *    cabinet or a meter box) over a pilot's reach;
 *  - a conduit (the M pipe) at 7 m, under the blue band, a gate valve in it
 *    part way;
 *  - high vents, and wall lamps over a Battloid's reach;
 *  - the main pipe (L) at about 20 m, clamped to the wall, over the
 *    Destroids' backs;
 *  - a cable tray with its cables under the ceiling.
 *
 * Nothing here is solid, so it is relief, as the hold's wall relief
 * (core/city/holdJoin) is, by the same rule: within a pilot's reach of the
 * floor nothing stands more than 0.4 m off its wall, within a Battloid's
 * height nothing more than 1 m (`SPACY_DRESS.reach`, the review of #1614),
 * and nothing anywhere more than `deep`. On the far wall nothing reaches into
 * a Destroid's back (`destroidClear`). Engine-free and seeded from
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
	/**
	 * Where a walker reaches the wall, nothing is deeper (the review of #1614):
	 * holdJoin's rule (core/city/holdJoin HOLD_JOIN). Under `pilot.height`, a
	 * pilot's head and a jump's top, at most `pilot.depth` off the wall; under
	 * `mech.height`, a Battloid's (Canon.md, 12.7 m), at most `mech.depth`. None
	 * of it is solid, so nothing a walker can touch stands out to meet them.
	 */
	reach: { pilot: { height: 3.2, depth: 0.4 }, mech: { height: 13, depth: 1 } },
	/** Wall items stand this far off the wall's face: never in its plane. */
	gap: 0.06,
	/**
	 * The main pipe (L, 0.5 m across in the pack): its scale, axis height and
	 * off the wall (its clamp's reach, the pack's 0.5); a clamp every
	 * `clampEvery` lengths, each drawn up to `stretch` long (a plain tube: as
	 * many lengths as at its first scale, 4). Over the Destroids' backpacks (`destroidClear`),
	 * which come within 1.9 m of the far wall up to 18 m.
	 */
	main: { scale: 3, y: 19.6, off: 1.5, clampEvery: 2, stretch: 1.7 },
	/** The conduit (M): its scale, axis height and off the wall, within a Battloid's reach (`reach.mech`). */
	conduit: { scale: 3, y: 7, off: 0.5 },
	/** The cable tray: its scale, under the ceiling by `below`, off the wall; its cables only along the long walls. */
	tray: { scale: 4, below: 2.1, off: 1.8 },
	/** A 2 m straight drawn at most this much longer along its run. */
	stretch: 1.25,
	/** The slots along a wall for its boxes, vents and lamps, this far apart. */
	pitch: 10,
	/** Junction boxes: their scale and foot, over a pilot's reach and under the conduit; at most `reach.mech.depth` deep. */
	box: { scale: 3.2, foot: 3.5 },
	/** Vents (Kitbash panels stood up): their scale, and the middles of the low and the high row. */
	vent: { scale: 4, low: 3.8, high: 13.6 },
	/**
	 * Wall lamps: their scale and height (the lamp hangs from it, 1.8 m), over
	 * a Battloid's reach: 2.3 m deep. Never behind a Destroid (a high vent
	 * there instead).
	 */
	lamp: { scale: 6, y: 15.2 },
	/**
	 * The Destroids' backs (the committed `destroid` model's body, behind its
	 * origin): from `low` to `high` up, within `half` of its middle along the
	 * far wall, it comes to `rear` behind its origin (SPACY.destroidBack 17 m
	 * off the wall), so a piece there keeps `margin` short of it.
	 */
	destroidClear: { low: 5.3, high: 18.1, half: 12.5, rear: 15.15, margin: 0.2 }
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
			each?: (s: number, k: number, len: number) => void,
			own?: (s: number, k: number, len: number) => boolean,
			stretch: number = t.stretch
		) => {
			const piece = 2 * scale;
			const n = Math.max(1, Math.ceil((s1 - s0) / (piece * stretch) - 1e-9));
			const len = (s1 - s0) / n;
			for (let k = 0; k < n; k++) {
				const s = s0 + len * k;
				if (!own?.(s, k, len)) put(item, s, off, y, runYaw, scale, { stretch: len / piece });
				each?.(s, k, len);
			}
			return n;
		};
		// ---- The main pipe, high, clamped to the wall.
		const M = t.main;
		run(
			'pipe-l-200',
			M.scale,
			M.off,
			f + M.y,
			(s, k, len) => {
				if (k % M.clampEvery === 1)
					put('pipe-l-clamp', s + len / 2, M.off, f + M.y, facing, M.scale);
			},
			undefined,
			M.stretch
		);
		// ---- The conduit under the band, a gate valve in it part way: between two
		// shorter lengths, as the bunker's valve loop lays it (core/city/bunkerDress),
		// never through a straight, where the two would flicker. A phone has no valve.
		const C = t.conduit;
		const valveAt = 1 + Math.floor(rnd() * 2);
		run('pipe-m-200', C.scale, C.off, f + C.y, undefined, (s, k, len) => {
			if (k !== valveAt || lowPower) return false;
			const valve = 0.5 * C.scale,
				half = (len - valve) / 2,
				stretch = { stretch: half / (2 * C.scale) };
			put('pipe-m-200', s, C.off, f + C.y, runYaw, C.scale, stretch);
			put('valve-m-gate', s + half, C.off, f + C.y, runYaw, C.scale);
			put('pipe-m-200', s + half + valve, C.off, f + C.y, runYaw, C.scale, stretch);
			return true;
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
		// A slot behind a Destroid (this wall the one its back is to): no lamp there.
		const D = t.destroidClear;
		const behind = (s: number) =>
			h.destroids.some((d) => {
				const offs = [d.z - r.z0, r.x1 - d.x, r.z1 - d.z, d.x - r.x0];
				if (offs.indexOf(Math.min(...offs)) !== wall) return false;
				const along = wall % 2 ? w.a[1] + w.along[1] * s - d.z : w.a[0] + w.along[0] * s - d.x;
				return Math.abs(along) < D.half + t.lamp.scale * 0.155;
			});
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
				if (behind(s))
					put('panel-vented', s, t.gap, f + t.vent.high, facing, t.vent.scale, upright);
				else put('wall-lamp', s, t.gap, f + t.lamp.y, facing, t.lamp.scale);
			}
		}
	});
	return out;
}
