/**
 * The slice's beat sequencer (spec, "The slice, beat by beat", beats 4-7).
 *
 *   free-flight -> contact -> chase -> entry -> ended
 *
 * A pure state machine stepped once per fixed simulation step with the
 * player's pose. Nothing here knows about Babylon or the DOM: the renderer
 * draws `intruder`, the HUD reads `phase`, and replay is `createMission()`.
 *
 * Beats 1-3 (load screen, deck, catapult) are src/core/intro/launch.ts and
 * open every run; with ?intro=0 the run starts in free flight where the game
 * spawns. Either way this machine starts at free flight.
 */
import {
	EPSILON_MS,
	add,
	clamp,
	cross,
	decay,
	dot,
	length,
	rotateVector,
	scale,
	slerp,
	sub,
	type Quat,
	type Vec3
} from '../math';
import { SPAWN_POSITION, shipLength } from '../sdf1';
import { NEW_SDF1_LAYOUT, crossedPortal, type Sdf1Layout } from './breach';
import { DOORS_HOLD_MS, DOORS_MS } from './doors';
import { buildPath, pointAt, tangentAt, type Path } from './path';
import { createTactics, outsideHull, stepTactics, type IntruderAi, type Tactics } from './tactics';

export type Phase = 'free-flight' | 'contact' | 'chase' | 'entry' | 'ended';

export interface MissionTuning {
	/** Beat 4. The slice's actual subject: do not rush it. */
	freeFlightSeconds: number;
	/** Intruder cruise along its route, metres/second. */
	intruderSpeed: number;
	/**
	 * Beyond this distance from the player the intruder holds position ("losing
	 * the intruder means it waits"). It runs at full speed inside half of it and
	 * slows linearly in between.
	 */
	waitDistance: number;
}

export const defaultMissionTuning: MissionTuning = {
	freeFlightSeconds: 12,
	intruderSpeed: 110,
	waitDistance: 700
};

/** Beat 5 lasts this long: the intruder crosses the view without waiting. */
export const CONTACT_MS = 3000;
/**
 * Past the portal by this much, the intruder is wholly inside and stops drawing.
 * The intruder's size, not the ship's: it does not scale with SDF1_SCALE.
 */
const HIDDEN_PAST_BREACH = 20;

export interface PlayerPose {
	position: Vec3;
	orientation: Quat;
}

export interface Intruder {
	position: Vec3;
	/** Rotates craft space (+Z forward, +Y up) into world space, like FlightState. */
	orientation: Quat;
	visible: boolean;
}

export interface MissionState {
	readonly phase: Phase;
	/** Time spent in the current phase. */
	readonly phaseMs: number;
	/** The intruder's route, built at contact from where the player is looking. */
	readonly path: Path | null;
	/** Arc length the intruder has covered along `path`. */
	readonly travelled: number;
	/** Arc length at which the route passes through the breach. */
	readonly breachAt: number;
	readonly intruder: Intruder | null;
	/** Player position at the previous step, for the trigger-plane crossing test. */
	readonly player: Vec3 | null;
	/** The tactical intruder's state (#192) through the chase; null when it is off. */
	readonly tactics: Tactics | null;
	/**
	 * The breach has been torn open (#390): by the first damaging hit on the
	 * intruder, or, if the player has not landed one, as it reaches its home
	 * run. Until then the elbow is plain, solid hull. Set once, never unset.
	 */
	readonly opened: boolean;
	/**
	 * Milliseconds since the breach was torn open (#2456), 0 on that step; null
	 * until then. The wreckage bursting out of it is a function of this
	 * (core/spaceWreck), so it keeps the sim's time and a replay clears it.
	 */
	readonly openedMs: number | null;
	/** The SDF-1 it plays out on (#589): its breach, the way in and the hull's box. */
	readonly ship: Sdf1Layout;
}

export type MissionStart = 'free-flight' | 'entry' | 'blown';

/** The way-in start's `openedMs`: blown long enough ago that its wreckage lies still. */
const LONG_OPEN_MS = 60_000;

/**
 * `?mission=entry` is a debug start (#200): the breach open and the intruder
 * already gone in, as if the chase had just ended, so the way in can be flown
 * without the chase. With `?intro=0&at=breach` the player starts lined up on it.
 * `?mission=blown` (a capture pose, #2456) is the same with the hull blowing now.
 */
export function pickMissionStart(search: string): MissionStart {
	const value = new URLSearchParams(search).get('mission')?.trim().toLowerCase();
	return value === 'entry' || value === 'blown' ? value : 'free-flight';
}

export function createMission(
	start: MissionStart = 'free-flight',
	ship: Sdf1Layout = NEW_SDF1_LAYOUT
): MissionState {
	const fresh: MissionState = {
		phase: 'free-flight',
		phaseMs: 0,
		path: null,
		travelled: 0,
		breachAt: 0,
		intruder: null,
		player: null,
		tactics: null,
		opened: false,
		openedMs: null,
		ship
	};
	if (start === 'free-flight') return fresh;
	// The route it would have flown from the spawn, walked to its end inside.
	const route = intruderRoute(
		{
			position: SPAWN_POSITION,
			orientation: { x: 0, y: 0, z: 0, w: 1 }
		},
		ship
	);
	const path = buildPath(route);
	return {
		...fresh,
		phase: 'entry',
		opened: true,
		openedMs: start === 'blown' ? 0 : LONG_OPEN_MS,
		path,
		travelled: path.total,
		breachAt: path.knots[route.length - 2]!,
		intruder: place(path, path.total, false)
	};
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Quaternion that turns +Z onto `forward`, keeping +Y as close to world up as it can. */
export function lookRotation(forward: Vec3): Quat {
	const f = forward;
	let r = { x: f.z, y: 0, z: -f.x }; // cross(worldUp, f)
	let rl = Math.hypot(r.x, r.z);
	if (rl < 1e-6) {
		r = { x: 1, y: 0, z: 0 };
		rl = 1;
	}
	r = { x: r.x / rl, y: 0, z: r.z / rl };
	const u = cross(f, r);
	// Columns r, u, f form the rotation matrix.
	const m00 = r.x,
		m01 = u.x,
		m02 = f.x;
	const m10 = r.y,
		m11 = u.y,
		m12 = f.y;
	const m20 = r.z,
		m21 = u.z,
		m22 = f.z;
	const trace = m00 + m11 + m22;
	if (trace > 0) {
		const s = 0.5 / Math.sqrt(trace + 1);
		return { w: 0.25 / s, x: (m21 - m12) * s, y: (m02 - m20) * s, z: (m10 - m01) * s };
	}
	if (m00 > m11 && m00 > m22) {
		const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
		return { w: (m21 - m12) / s, x: 0.25 * s, y: (m01 + m10) / s, z: (m02 + m20) / s };
	}
	if (m11 > m22) {
		const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
		return { w: (m02 - m20) / s, x: (m01 + m10) / s, y: 0.25 * s, z: (m12 + m21) / s };
	}
	const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
	return { w: (m10 - m01) / s, x: (m02 + m20) / s, y: (m12 + m21) / s, z: 0.25 * s };
}

/** Clearance kept around the hull's box: 60 m at canon size, scaled with the ship. */
export const HULL_PAD = shipLength(60);
const AXES = ['x', 'y', 'z'] as const;
type Hull = Sdf1Layout['hull'];
const insideHull = (hull: Hull, p: Vec3) =>
	AXES.every((a) => p[a] > hull.min[a] - HULL_PAD && p[a] < hull.max[a] + HULL_PAD);

/** Slab test: does the segment a-b pass through the hull box grown by HULL_PAD? */
function hitsHull(hull: Hull, a: Vec3, b: Vec3): boolean {
	let t0 = 0,
		t1 = 1;
	for (const axis of AXES) {
		const lo = hull.min[axis] - HULL_PAD;
		const hi = hull.max[axis] + HULL_PAD;
		const d = b[axis] - a[axis];
		if (Math.abs(d) < 1e-9) {
			if (a[axis] < lo || a[axis] > hi) return false;
			continue;
		}
		let near = (lo - a[axis]) / d;
		let far = (hi - a[axis]) / d;
		if (near > far) [near, far] = [far, near];
		t0 = Math.max(t0, near);
		t1 = Math.min(t1, far);
		if (t0 > t1) return false;
	}
	return true;
}

/** Contact must never begin on top of the camera (#64 review). */
const MIN_SPAWN_DISTANCE = 200;

/**
 * A waypoint that would sit inside the padded hull box is moved clear of it.
 * First choice: pull it back towards the player until it clears the box, so it
 * stays in front of them and in view. If that would leave it closer than
 * MIN_SPAWN_DISTANCE (the player is admiring the hull close in), or the player
 * is inside the padding, it leaves through the box face that moves it least
 * while keeping that distance (#56 and #64 reviews).
 */
function clearOfHull(hull: Hull, point: Vec3, player: Vec3): Vec3 {
	if (!insideHull(hull, point)) return point;
	const margin = 1;
	const far = (p: Vec3) =>
		Math.hypot(p.x - player.x, p.y - player.y, p.z - player.z) >= MIN_SPAWN_DISTANCE;
	if (!insideHull(hull, player)) {
		let t = Infinity,
			face: (typeof AXES)[number] = 'x';
		for (const a of AXES) {
			const d = player[a] - point[a];
			let ta = Infinity;
			if (d > 0) ta = (hull.max[a] + HULL_PAD + margin - point[a]) / d;
			if (d < 0) ta = (hull.min[a] - HULL_PAD - margin - point[a]) / d;
			if (ta < t) {
				t = ta;
				face = a;
			}
		}
		const pulled = add(
			point,
			scale({ x: player.x - point.x, y: player.y - point.y, z: player.z - point.z }, t)
		);
		if (far(pulled)) return pulled;
		// Too close: slide it across the face it came out of, away from the
		// player, until it is MIN_SPAWN_DISTANCE off. Both waypoints then sit on
		// the same outside plane, so the stretch between them cannot cut a corner
		// of the hull. Left stays left, right stays right.
		const h = Math.abs(pulled[face] - player[face]);
		const reach = Math.sqrt(Math.max(0, MIN_SPAWN_DISTANCE ** 2 - h * h)) + margin;
		const side = { x: pulled.x - player.x, y: pulled.y - player.y, z: pulled.z - player.z };
		side[face] = 0;
		let len = Math.hypot(side.x, side.y, side.z);
		if (len < 1e-6) {
			side[face === 'y' ? 'x' : 'y'] = 1;
			len = 1;
		}
		const slid = { ...pulled };
		for (const a of AXES) if (a !== face) slid[a] = player[a] + (side[a] / len) * reach;
		return slid;
	}
	const exits: { at: Vec3; move: number }[] = [];
	for (const a of AXES) {
		for (const [edge, out] of [
			[hull.min[a] - HULL_PAD - margin, -1],
			[hull.max[a] + HULL_PAD + margin, 1]
		] as const) {
			exits.push({ at: { ...point, [a]: edge }, move: (edge - point[a]) * out });
		}
	}
	exits.sort((x, y) => x.move - y.move);
	// Every face exit lies on the box surface; at least one is far from any
	// player near the box (it is thousands of metres tall), so this always finds one.
	return (exits.find((e) => far(e.at)) ?? exits[0]!).at;
}

/**
 * The intruder's waypoints. It appears ahead and to the right of wherever the
 * player is looking, crosses to the left (beat 5), then runs for the breach:
 * to the mouth of the way in (mission/breach.ts Sdf1Layout), down it between
 * the carriers, and through the turn onto a straight run-in along the breach's
 * normal, so the hull fills the frame behind it (beat 6). When contact happens
 * on the far side of the ship, it swings around the hull rather than through
 * it.
 *
 * Taste call: every offset below is a guess, cheap to change. The ones about
 * the player (ahead, right, up) are the player's scale and stay as they are;
 * the ones about the ship are canon-size figures scaled with it (shipLength).
 */
export function intruderRoute(player: PlayerPose, ship: Sdf1Layout = NEW_SDF1_LAYOUT): Vec3[] {
	const q = player.orientation;
	const p = player.position;
	const fwd = rotateVector(q, { x: 0, y: 0, z: 1 });
	const right = rotateVector(q, { x: 1, y: 0, z: 0 });
	const up = rotateVector(q, { x: 0, y: 1, z: 0 });
	const at = (f: number, r: number, u: number) =>
		add(add(add(p, scale(fwd, f)), scale(right, r)), scale(up, u));
	const start = clearOfHull(ship.hull, at(420, 240, 40), p);
	const cross = clearOfHull(ship.hull, at(480, -240, 10), p);
	return [start, cross, ...inAtTheMouth(ship, cross)];
}

/**
 * From `at`, outside the hull's padded box, to the breach and through it: round
 * the hull if the way to the mouth of the way in crosses it, on the side `at`
 * is on, then in at the mouth from in front of it, down the way in (mission/
 * breach.ts Sdf1Layout) and square on through the portal.
 */
export function inAtTheMouth(ship: Sdf1Layout, at: Vec3): Vec3[] {
	const { center: c, normal: n } = ship.breach;
	const [mouth, ...turn] = ship.wayIn;
	const route: Vec3[] = [];
	if (hitsHull(ship.hull, at, mouth!)) {
		const side = at.z < 0 ? -1 : 1;
		const flank = add(mouth!, { x: shipLength(150), y: 0, z: side * shipLength(450) });
		if (hitsHull(ship.hull, at, flank)) {
			route.push({ x: at.x, y: at.y, z: side * shipLength(500) });
		}
		route.push(flank);
	}
	route.push(mouth!, ...turn, c, add(c, scale(n, -shipLength(60))));
	return route;
}

function place(path: Path, travelled: number, visible: boolean): Intruder {
	return {
		position: pointAt(path, travelled),
		orientation: lookRotation(tangentAt(path, travelled)),
		visible
	};
}

/**
 * A wounded intruder's dash (#390): a route from `from` straight to the mouth of
 * the way in, then down it and through the breach as before. If the straight
 * line crosses the hull it goes round it, as the first route does; if it starts
 * inside the hull's padding it leaves through the nearest face first, unless it
 * is already on the way in (#391), when it carries on down it from the nearest
 * point. Everything is keyed off the ship's breach and way in, so a moved
 * breach moves it.
 */
export function dashRoute(from: Vec3, ship: Sdf1Layout = NEW_SDF1_LAYOUT): Vec3[] {
	const { center: c, normal: n } = ship.breach;
	if (insideHull(ship.hull, from)) {
		const way = [...ship.wayIn, c];
		const near = way.map((p) => length(sub(p, from)));
		const i = near.indexOf(Math.min(...near));
		if (near[i]! < shipLength(150)) {
			// Joined ahead of where it is: the next point if it is already past this one.
			const past = i + 1 < way.length && dot(sub(way[i + 1]!, way[i]!), sub(from, way[i]!)) > 0;
			return [from, ...way.slice(past ? i + 1 : i), add(c, scale(n, -shipLength(60)))];
		}
		const out = outsideHull(ship.hull, from, HULL_PAD + 1);
		return [from, out, ...inAtTheMouth(ship, out)];
	}
	return [from, ...inAtTheMouth(ship, from)];
}

/** How quickly the tactical intruder turns to face where it is going, seconds. */
const TURN_TAU = 0.35;

/**
 * The chase with the tactical intruder (#192, tactics.ts): the brain picks the
 * move, the route stays its spine, and it goes in at the breach as before.
 */
function chaseWithTactics(
	state: MissionState,
	base: MissionState,
	player: PlayerPose,
	dtMs: number,
	tuning: MissionTuning,
	ai: IntruderAi,
	foe: number,
	wounded: boolean
): MissionState {
	let leg = state;
	// The first step wounded: off the rest of the route, straight for the breach (#390).
	if (wounded && ai.woundedBreak && leg.tactics?.dashPace === undefined) {
		const points = dashRoute(leg.intruder!.position, leg.ship);
		const dash = buildPath(points);
		const paceNeeded = dash.total / (tuning.intruderSpeed * ai.dashSeconds);
		leg = {
			...leg,
			path: dash,
			travelled: 0,
			breachAt: dash.knots[points.length - 2]!,
			tactics: {
				...(leg.tactics ?? createTactics()),
				offset: { x: 0, y: 0, z: 0 },
				velocity: { x: 0, y: 0, z: 0 },
				dashPace: clamp(paceNeeded, ai.pace.retreat, ai.dashMaxPace)
			}
		};
	}
	const path = leg.path!;
	const intruder = leg.intruder!;
	const route = pointAt(path, leg.travelled);
	const { tactics, pace } = stepTactics(
		leg.tactics ?? createTactics(),
		{
			route,
			intruder: intruder.position,
			player,
			remaining: leg.breachAt - leg.travelled,
			wait: tuning.waitDistance,
			foe,
			wounded,
			hull: leg.ship.hull
		},
		dtMs,
		ai
	);
	const stride = (tuning.intruderSpeed * dtMs) / 1000;
	const travelled = Math.min(leg.travelled + stride * pace, path.total);
	const spine = pointAt(path, travelled);
	const offset = add(spine, tactics.offset);
	// Off its route it stays clear of the hull; on it, the route already does.
	const position =
		length(tactics.offset) > 1e-6 ? outsideHull(leg.ship.hull, offset, ai.coverPad / 2) : offset;
	const moved = sub(position, intruder.position);
	const facing =
		length(moved) > 1e-3 ? lookRotation(scale(moved, 1 / length(moved))) : intruder.orientation;
	// Capped so a reversal reads as a turn, not a snap.
	const orientation = slerp(intruder.orientation, facing, 1 - decay(dtMs, TURN_TAU), 0.1);
	// Torn open by the hit, or by the intruder reaching its home run: the same step as the flee.
	const opened =
		leg.opened || (ai.woundedBreak && (wounded || leg.breachAt - travelled < ai.homeRun));
	const next = {
		...base,
		path,
		breachAt: leg.breachAt,
		travelled,
		tactics,
		opened,
		intruder: { position, orientation, visible: true }
	};
	if (travelled < leg.breachAt) return next;
	return { ...next, phase: 'entry', phaseMs: 0, opened: true };
}

/** One fixed step, and the time since the breach blew (#2456) with it. */
export function stepMission(...args: Parameters<typeof stepPhase>): MissionState {
	const [state, , dtMs] = args;
	const next = stepPhase(...args);
	if (!next.opened) return next;
	return { ...next, openedMs: state.openedMs === null ? 0 : state.openedMs + dtMs };
}

function stepPhase(
	state: MissionState,
	player: PlayerPose,
	dtMs: number,
	tuning: MissionTuning,
	ai: IntruderAi | null = null,
	/** The player's shield, 0-1 (#227), for the tactical intruder: it presses a weak player. */
	foe = 1,
	/** The intruder has taken its first damaging hit (#390): it breaks for the breach. */
	wounded = false
): MissionState {
	const phaseMs = state.phaseMs + dtMs;
	const base = { ...state, phaseMs, player: player.position };
	// The hole is open before the intruder is in (#390): the player may fly in ahead of it.
	if (
		state.opened &&
		(state.phase === 'contact' || state.phase === 'chase') &&
		state.player &&
		crossedPortal(state.ship.breach, state.player, player.position)
	) {
		return { ...base, phase: 'ended', phaseMs: 0 };
	}
	const stride = (tuning.intruderSpeed * dtMs) / 1000;
	switch (state.phase) {
		case 'free-flight': {
			if (phaseMs < tuning.freeFlightSeconds * 1000 - EPSILON_MS) return base;
			const route = intruderRoute(player, state.ship);
			const path = buildPath(route);
			return {
				...base,
				phase: 'contact',
				phaseMs: 0,
				path,
				travelled: 0,
				breachAt: path.knots[route.length - 2]!,
				intruder: place(path, 0, true)
			};
		}
		case 'contact': {
			const path = state.path!;
			const travelled = state.travelled + stride;
			// A hit this early still tears the hole (it flees as the chase starts).
			const opened = state.opened || (wounded && !!ai?.woundedBreak);
			const next = { ...base, travelled, opened, intruder: place(path, travelled, true) };
			return phaseMs < CONTACT_MS - EPSILON_MS ? next : { ...next, phase: 'chase', phaseMs: 0 };
		}
		case 'chase': {
			if (ai) return chaseWithTactics(state, base, player, dtMs, tuning, ai, foe, wounded);
			const path = state.path!;
			const gap = distance(player.position, state.intruder!.position);
			const full = tuning.waitDistance / 2;
			const pace = clamp((tuning.waitDistance - gap) / (tuning.waitDistance - full), 0, 1);
			if (pace === 0) return base;
			const travelled = Math.min(state.travelled + stride * pace, path.total);
			const next = { ...base, travelled, intruder: place(path, travelled, true) };
			if (travelled < state.breachAt) return next;
			return { ...next, phase: 'entry', phaseMs: 0, opened: true };
		}
		case 'entry': {
			const path = state.path!;
			const travelled = Math.min(state.travelled + stride, path.total);
			const inside = travelled < state.breachAt + HIDDEN_PAST_BREACH;
			const next = { ...base, travelled, intruder: place(path, travelled, inside) };
			if (state.player && crossedPortal(state.ship.breach, state.player, player.position)) {
				return { ...next, phase: 'ended', phaseMs: 0 };
			}
			return next;
		}
		case 'ended':
			return { ...base, player: state.player };
	}
}

/**
 * How long the black waits for the city before it gives up and offers the
 * replay instead (#215): a real stall, not a slow load. It was 12 s, which a
 * normal fetch and build could outlast, so the replay prompt showed over a
 * city that was still on its way (#904). The flow (arrival/flow) gives up at
 * the same moment, so the city never comes in under the prompt.
 */
export const ARRIVAL_STALL_MS = 45_000;

/**
 * Whether the black has held for the city for `ARRIVAL_STALL_MS` (#904): from
 * the doors' shut with them, from the crossing without.
 */
export function arrivalStalled(msSinceEnd: number, doors: boolean): boolean {
	const held = doors ? msSinceEnd - DOORS_MS - DOORS_HOLD_MS : msSinceEnd;
	return held >= ARRIVAL_STALL_MS;
}

export interface EndingVisual {
	/** Opacity of the door flash. */
	flash: number;
	/** Opacity of the cut to black. */
	black: number;
	/** Whether to offer the replay. */
	prompt: boolean;
}

/**
 * Beat 7's ending, by time since the player crossed the portal. Taste call: timings.
 * With `doors` (#200, `?autopilot=on`) the doors are seen closing, so there is
 * no flash, and the black and the replay wait until they have met. With
 * `arrives` (#215) the black holds for the city instead of offering the replay.
 */
export function endingVisual(msSinceEnd: number, doors = false, arrives = false): EndingVisual {
	if (doors) {
		const shut = msSinceEnd - DOORS_MS - DOORS_HOLD_MS;
		// With the arrival (#215) the black is the city's load cover: no replay,
		// unless the city never comes (a failed or stalled load).
		const prompt = arrives ? arrivalStalled(msSinceEnd, true) : shut >= 1000;
		return { flash: 0, black: clamp(shut / 300, 0, 1), prompt };
	}
	return {
		flash: msSinceEnd < 60 ? 1 : clamp(1 - (msSinceEnd - 60) / 240, 0, 1),
		black: clamp((msSinceEnd - 120) / 300, 0, 1),
		// Without the doors too, the black holds for a city that is coming (#904).
		prompt: arrives ? arrivalStalled(msSinceEnd, false) : msSinceEnd >= 1200
	};
}
