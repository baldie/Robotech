/**
 * `?beaconpose=` (#927, capture and test only), with `?at=chase` and the
 * beacon on: the run staged for a screenshot of the targeting beacon.
 *
 * - `carry`: parked, out on the street beside the Veritech, the beacon in hand.
 * - `walk`: on a roof near the start with the beacon planted, the Destroid
 *   halfway down its street toward its post.
 * - `strike`: the same, the Destroid at its post, its volley about to leave.
 * - `street`: the Destroid standing at its post, held there, and the pilot on
 *   the street 70 m on past it, looking back up at it.
 *
 * No foe on the street in any of them: the shots are of the beacon and the
 * Destroid, and one hit kills on foot. Engine-free.
 */
import { heightAbove } from '../gear/gear';
import { lookRotation } from '../mission/sequencer';
import { PARKED } from '../depot/pose';
import type { Run, RunRules } from '../run';
import { BEACON, plant, roofUnder, type RoofPart } from './beacon';

export type BeaconPoseKind = 'carry' | 'walk' | 'strike' | 'street';

const KINDS: readonly BeaconPoseKind[] = ['carry', 'walk', 'strike', 'street'];

export function beaconPoseKind(search: string): BeaconPoseKind | null {
	const asked = new URLSearchParams(search).get('beaconpose')?.trim().toLowerCase();
	return KINDS.find((k) => k === asked) ?? null;
}

/** `?beaconfire=<ms>` with `strike`: how long until the volley leaves, so a slow capture catches it. */
export function beaconFireIn(search: string): number {
	const ms = Number(new URLSearchParams(search).get('beaconfire'));
	return Number.isFinite(ms) && ms > 0 ? ms : 1200;
}

/** The roof the poses plant on: low, broad and near the start, with a street for the Destroid. */
function roofNear(
	run: Run,
	rules: RunRules
): { roof: RoofPart; at: { x: number; y: number; z: number } } | null {
	const b = rules.beacon;
	if (!b) return null;
	const { x, z } = run.craft.position;
	let best: { roof: RoofPart; at: { x: number; y: number; z: number }; d: number } | null = null;
	for (const r of b.roofs) {
		if (r.y1 < 12 || r.y1 > 45 || r.x1 - r.x0 < 16 || r.z1 - r.z0 < 16) continue;
		const at = { x: (r.x0 + r.x1) / 2, y: r.y1, z: (r.z0 + r.z1) / 2 };
		const d = Math.hypot(at.x - x, at.z - z);
		if (best && d >= best.d) continue;
		// Open roof, not under a tower standing on it, with room to step back.
		if (roofUnder(b.roofs, at, b.tuning) !== r) continue;
		if (
			b.roofs.some(
				(o) =>
					o !== r &&
					o.y1 > r.y1 &&
					Math.max(o.x0 - at.x, at.x - o.x1, o.z0 - at.z, at.z - o.z1) < 12
			)
		)
			continue;
		const post = b.post(at);
		if (!post) continue;
		// Out from the middle (where a lift's housing stands) to 4 m in from the edge facing the Destroid.
		const dx = post.post.x - at.x,
			dz = post.post.z - at.z;
		const n = Math.hypot(dx, dz) || 1;
		const ux = dx / n,
			uz = dz / n;
		const reach = Math.min(
			ux ? ((ux > 0 ? r.x1 : r.x0) - at.x) / ux : Infinity,
			uz ? ((uz > 0 ? r.z1 : r.z0) - at.z) / uz : Infinity
		);
		const k = Math.max(0, reach - 4);
		const edge = { x: at.x + ux * k, y: r.y1, z: at.z + uz * k };
		if (roofUnder(b.roofs, edge, b.tuning) !== r) continue;
		best = { roof: r, at: edge, d };
	}
	return best;
}

/** `run` turned into the pose, or null when the run has no beacon, no on foot or nowhere to stand. */
export function beaconPose(
	run: Run,
	rules: RunRules,
	kind: BeaconPoseKind,
	/** For `strike`: ms of the run's clock until the volley leaves (`?beaconfire=`). */
	fireIn = 1200
): Run | null {
	const g = rules.guardian;
	const foot = rules.foot;
	const b = rules.beacon;
	if (!g || !foot || !b || !run.beacon) return null;
	const { x, z } = run.craft.position;
	const drop = heightAbove(g.ground, { x, y: run.craft.position.y, z });
	if (!Number.isFinite(drop)) return null;
	const street = run.craft.position.y - drop;
	const craft = {
		position: { x, y: street + g.tuning.parkFootHeight, z },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	const out = foot.code.exitPilot(craft, PARKED, g.tuning, foot.tuning, foot.world);
	if (!out) return null;
	const parked: Run = {
		...run,
		arrival: run.arrival && { ...run.arrival, phase: 'flight' },
		craft,
		craftBefore: craft,
		mode: PARKED,
		foot: out,
		footBefore: out,
		lead: null,
		waves: null,
		beacon: { ...run.beacon, phase: 'carried' }
	};
	if (kind === 'carry') return parked;
	const near = roofNear(parked, rules);
	if (!near) return null;
	const post = b.post(near.at);
	if (!post) return null;
	const t = b.tuning ?? BEACON;
	const walkMs =
		(Math.hypot(post.post.x - post.from.x, post.post.z - post.from.z) / t.walkSpeed) * 1000;
	// Planted this long ago: halfway down its street, or a beat before its volley.
	const ago = kind === 'walk' ? t.arriveMs + walkMs * 0.5 : t.arriveMs + walkMs + t.aimMs - fireIn;
	const planted = plant(parked.beacon!, near.at, b.roofs, run.clock - ago, post, t);
	if (planted.phase !== 'planted' || !planted.strike) return null;
	if (kind === 'street') {
		// Held at its post a minute for the shot, the pilot down on the street before it.
		const held = { ...planted, strike: { ...planted.strike, fireAt: run.clock + 60_000 } };
		// Down the street it walked out of, past its post: on the street, not in a building.
		const away = Math.atan2(post.post.x - post.from.x, post.post.z - post.from.z);
		const at = {
			x: post.post.x + Math.sin(away) * 70,
			y: post.post.y,
			z: post.post.z + Math.cos(away) * 70
		};
		const pilot = foot.code.createPilot(at, away + Math.PI);
		return { ...parked, foot: pilot, footBefore: pilot, beacon: held };
	}
	// On the roof a step back from the beacon, facing where the Destroid comes from.
	const face = Math.atan2(post.post.x - near.at.x, post.post.z - near.at.z);
	const back = { x: -Math.sin(face) * 3, z: -Math.cos(face) * 3 };
	const pilot = foot.code.createPilot(
		{ x: near.at.x + back.x, y: near.at.y, z: near.at.z + back.z },
		face
	);
	return { ...parked, foot: pilot, footBefore: pilot, beacon: planted };
}
