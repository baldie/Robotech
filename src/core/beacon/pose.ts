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
 * - `cut` (#1030): the strike as a cutscene, the run's clock a beat into the
 *   shot `?beaconcut=` names (hatch, lift, fire, cross, impact, down; hatch
 *   by default), the volley already worked out from the third shot on.
 *
 * In `walk`, `strike`, `street` and `cut`, two battle pods stand on the
 * streets inside the beacon's marks, off to the side of the line from the
 * beacon to the Destroid (#1282, `staged`): what it fires at, so a capture
 * shows it facing and shelling them, not the player's roof. The pilot on the
 * roof looks between the Destroid and them. Engine-free.
 */
import { heightAbove } from '../gear/gear';
import { lookRotation } from '../mission/sequencer';
import { PARKED } from '../depot/pose';
import { occludersOf, type Run, type RunRules } from '../run';
import { withStand } from './step';
import { allFoes, foeSpots, idOf, slotOf } from '../body/foes';
import { FOE_LOOKS, foeModel } from '../foes/pods';
import { createHealth } from '../combat/damage';
import { startRoam } from '../guide/roam';
import type { Lead } from '../guide/lead';
import type { Vec3 } from '../math';
import {
	BEACON,
	headingTo,
	plant,
	roofUnder,
	roundsAim,
	strikeTargets,
	volley,
	volleyAim,
	type Beacon,
	type BeaconTuning,
	type RoofPart
} from './beacon';
import {
	CUT_SHOTS,
	cutFlight,
	cutTimes,
	DESTROID_CUT,
	strikeDelayed,
	withCut,
	type CutShot
} from './cutscene';

export type BeaconPoseKind = 'carry' | 'walk' | 'strike' | 'street' | 'cut';

const KINDS: readonly BeaconPoseKind[] = ['carry', 'walk', 'strike', 'street', 'cut'];

/** `?beaconcut=<shot>` with `cut`: the shot to stand in (#1030); hatch by default. */
export function beaconCutShot(search: string): CutShot {
	const asked = new URLSearchParams(search).get('beaconcut')?.trim().toLowerCase();
	return CUT_SHOTS.find((k) => k === asked) ?? 'hatch';
}

/** How far into each shot (ms) the `cut` pose stands: doors parting, lift halfway, the first rounds away, ... */
export const CUT_POSE_INTO: Readonly<Record<CutShot, number>> = {
	hatch: 1300,
	lift: 1800,
	fire: 2900,
	cross: 700,
	impact: 900,
	down: 600
};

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
	fireIn = 1200,
	/** For `cut`: the shot to stand in. */
	shot: CutShot = 'hatch'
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
	const t = b.tuning ?? BEACON;
	const post = b.post(near.at);
	// The foes it fires at (#1282), off to the side of the beacon's line to where
	// it fires from: the cut's hatch, or the walk-out's post.
	const from = kind === 'cut' ? (b.cut?.hatch(near.at, foeSpots(parked))?.at ?? null) : post?.post;
	const toward = from ? headingTo(near.at, from) : 0;
	const foes = staged(rules, near.at, toward, street, t);
	const posed: Run = foes.length
		? {
				...parked,
				lead: foes[0]!,
				waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts: foes.slice(1) }
			}
		: parked;
	if (kind === 'cut') return cutPose(posed, rules, near.at, shot);
	if (!post) return null;
	const walkMs =
		(Math.hypot(post.post.x - post.from.x, post.post.z - post.from.z) / t.walkSpeed) * 1000;
	// Planted this long ago: halfway down its street, or a beat before its volley.
	const ago = kind === 'walk' ? t.arriveMs + walkMs * 0.5 : t.arriveMs + walkMs + t.aimMs - fireIn;
	const plain = plant(parked.beacon!, near.at, b.roofs, run.clock - ago, post, t);
	if (plain.phase !== 'planted' || !plain.strike || !plain.planted) return null;
	// It faces where its volley will land on the staged foes (#1282), as core/run aims it.
	const seed = Math.round(plain.planted.clock) + plain.planted.building * 7919;
	const planted = aimed(plain, posed, seed, t);
	if (kind === 'street') {
		// Held at its post a minute for the shot, the pilot down on the street before it.
		const held = { ...planted, strike: { ...planted.strike!, fireAt: run.clock + 60_000 } };
		// Down the street it walked out of, past its post: on the street, not in a building.
		const away = Math.atan2(post.post.x - post.from.x, post.post.z - post.from.z);
		const at = {
			x: post.post.x + Math.sin(away) * 70,
			y: post.post.y,
			z: post.post.z + Math.cos(away) * 70
		};
		const pilot = foot.code.createPilot(at, away + Math.PI);
		return { ...posed, foot: pilot, footBefore: pilot, beacon: held };
	}
	// On the roof a step back from the beacon, facing between where the Destroid comes from and its targets.
	const face = foes.length ? between(toward, headingTo(near.at, middleOf(foes))) : toward;
	const back = { x: -Math.sin(face) * 3, z: -Math.cos(face) * 3 };
	const pilot = foot.code.createPilot(
		{ x: near.at.x + back.x, y: near.at.y, z: near.at.z + back.z },
		face
	);
	return { ...posed, foot: pilot, footBefore: pilot, beacon: planted };
}

/** Halfway from heading `a` to heading `b`, the short way round. */
const between = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 2;

const middleOf = (foes: readonly Lead[]): Vec3 => ({
	x: foes.reduce((n, f) => n + f.position.x, 0) / foes.length,
	y: 0,
	z: foes.reduce((n, f) => n + f.position.z, 0) / foes.length
});

/** Where each of `run`'s live foes stands (#1098, as core/run reckons it): a walker's soles. */
function standing(run: Run): (Vec3 | null)[] {
	return [run.lead, ...(run.waves?.escorts ?? [])].map((f) =>
		f ? { ...f.position, y: f.walker ? f.position.y - f.walker.stand : f.position.y } : null
	);
}

/** `b` (planted) with its strike's targets marked and its aim on them, as core/run's step sets them. */
function aimed(b: Beacon, run: Run, seed: number, t: BeaconTuning): Beacon {
	const s = b.strike;
	if (!s || !b.planted) return b;
	const spots = standing(run);
	const slots = strikeTargets(b, spots, s.post, t);
	const aim = volleyAim(
		b.planted.at,
		slots.map((i) => spots[i]!),
		seed,
		s.post.y,
		t
	);
	// Marked by id (#1540), as core/run marks them.
	const foes = allFoes(run);
	const marked = slots.map((i) => idOf(foes[i]!, i));
	return { ...b, marked, strike: { ...s, ...(aim ? { aim } : {}) } };
}

/** The staged foes' spots on plan: this far from the beacon (m), inside its marks, past its safe ring. */
const STAGE = {
	near: 100,
	far: 160,
	off: (55 * Math.PI) / 180,
	apart: 50,
	count: 2,
	step: 10
} as const;

/**
 * Battle pods standing in the streets round the beacon at `at` (#1282):
 * `STAGE.near` to `STAGE.far` m out, the nearest to `STAGE.off` off the
 * heading `toward` the Destroid's post (so it visibly turns away from the
 * player's roof to fire), `STAGE.apart` or more apart. Each roams from where
 * it stands. None without the city's streets to roam.
 */
function staged(
	rules: RunRules,
	at: Vec3,
	toward: number,
	street: number,
	t: BeaconTuning
): Lead[] {
	const roam = rules.roam;
	if (!roam) return [];
	const w = roam.world;
	const spots: { x: number; z: number; score: number }[] = [];
	// Along the middle of every street, every `STAGE.step` m: on the street, not in a building.
	const along: { x: number; z: number }[] = [];
	const [x0, x1] = [w.xs[0]!, w.xs[w.xs.length - 1]!];
	const [z0, z1] = [w.zs[0]!, w.zs[w.zs.length - 1]!];
	for (const x of w.xs) for (let z = z0; z <= z1; z += STAGE.step) along.push({ x, z });
	for (const z of w.zs) for (let x = x0; x <= x1; x += STAGE.step) along.push({ x, z });
	for (const { x, z } of along) {
		const d = Math.hypot(x - at.x, z - at.z);
		if (d < Math.max(STAGE.near, t.safe) || d > Math.min(STAGE.far, t.markRadius)) continue;
		const h = headingTo(at, { x, y: 0, z });
		const off = Math.abs(Math.atan2(Math.sin(h - toward), Math.cos(h - toward)));
		spots.push({ x, z, score: Math.abs(off - STAGE.off) });
	}
	spots.sort((a, b) => a.score - b.score);
	const picked: { x: number; z: number }[] = [];
	for (const p of spots) {
		if (picked.length >= STAGE.count) break;
		if (picked.every((q) => Math.hypot(p.x - q.x, p.z - q.z) >= STAGE.apart)) picked.push(p);
	}
	const role = 'tactical' as const;
	const stand = FOE_LOOKS[foeModel(role, rules.pods)].stand;
	return picked.map((p, k) => {
		const position = { x: p.x, y: stand === null ? street + 40 : street + stand, z: p.z };
		const foe: Lead = {
			orientation: lookRotation({ x: at.x - p.x, y: 0, z: at.z - p.z }),
			moving: false,
			health: createHealth('grunt'),
			role,
			position,
			before: position,
			roam: null,
			drop: null,
			travelled: 1,
			walker:
				stand === null ? null : { stand, grounded: true, stride: 0, hopMs: 1e9, ground: street }
		};
		return startRoam(foe, roam, k + 1);
	});
}

/** The `cut` pose (#1030): planted at `at`, the cut's clock a beat into `shot`. */
function cutPose(
	parked: Run,
	rules: RunRules,
	at: { x: number; y: number; z: number },
	shot: CutShot
): Run | null {
	const b = rules.beacon;
	const foot = rules.foot;
	const cut = b?.cut;
	const hatch = cut?.hatch(at, foeSpots(parked));
	if (!b || !foot || !cut || !hatch || !parked.beacon) return null;
	const t = b.tuning ?? BEACON;
	const ct = cut.tuning ?? DESTROID_CUT;
	const plain = plant(parked.beacon, at, b.roofs, 0, { from: hatch.at, post: hatch.at }, t);
	let planted = withCut(plain, hatch, ct);
	let s = planted.strike;
	if (!s || !planted.planted) return null;
	const order = CUT_SHOTS.indexOf(shot);
	// It faces where its volley lands on the staged foes (#1282), as core/run aims it;
	// from the fire shot on, the volley is in the air.
	const seed = planted.planted.building * 7919;
	planted = aimed(planted, parked, seed, t);
	s = planted.strike!;
	const plantedAt = planted.planted!;
	if (order >= CUT_SHOTS.indexOf('fire')) {
		const spots = standing(parked);
		const foes = allFoes(parked);
		const targets = planted.marked.map((id) => spots[slotOf(foes, id)]!);
		const rounds = volley(s.post, at, targets, s.fireAt, seed, s.post.y, cutFlight(t, ct));
		const aim = roundsAim(rounds) ?? s.aim;
		s = { ...s, rounds, ...(aim ? { aim } : {}), ...(rounds.length ? {} : { held: true }) };
		// The impact shot's camera clear of the buildings (#3076), as core/run places it.
		if (rounds.length && s.cut) s = { ...s, cut: withStand(s, s.cut, at, occludersOf(rules)) };
	}
	const k = cutTimes(s, ct, t);
	const starts: Record<CutShot, number> = {
		hatch: k.hatch,
		lift: k.lift,
		fire: k.up,
		cross: k.cross,
		impact: k.impact,
		down: k.down
	};
	const now = starts[shot] + CUT_POSE_INTO[shot];
	s = { ...s, landed: s.rounds.filter((r) => r.landAt <= now).length };
	// The plant moved so that `now` is the run's clock.
	const shift = parked.clock - now;
	planted = {
		...planted,
		planted: { ...plantedAt, clock: plantedAt.clock + shift },
		strike: strikeDelayed(s, shift)
	};
	const pilot = foot.code.createPilot(at, 0);
	return { ...parked, foot: pilot, footBefore: pilot, beacon: planted };
}
