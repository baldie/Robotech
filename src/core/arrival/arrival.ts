/**
 * The arrival inside the SDF-1 (#215): what replaces beat 7's cut to black
 * when the doors have shut behind the fighter.
 *
 *   (doors shut, black) -> descent -> handover -> flight
 *
 * Under the black the city loads (main.ts). The black then lifts on a camera
 * in Macross City looking up at the way in: since #594 the doors high on the
 * hold's end wall, which the fighter flies out of level, still the flight from
 * outside, before gravity bends it down (arrival/wall); with `?entry=ceiling`
 * the torn ceiling, as below. The fighter comes down
 * through the hole on rails, seen from below; the camera swings round it into
 * the chase seat as it levels out over the roofs, the way the launch intro
 * swings from showing the ship to the seat (core/intro/launch). Then gravity
 * takes it (core/flight/gravity) and the controls come back to the player
 * over `handoverMs`, in chase view, looking down the boulevard.
 *
 * It is an arrival, not a cutscene: about three seconds from the black lifting
 * to the stick, whatever the speed the craft came in at.
 *
 * Engine-free, stepped on fixed steps by core/run.ts; main.ts draws it.
 */
import type { ChaseView } from '../camera/chase';
import type { FlightState } from '../flight/model';
import {
	EPSILON_MS,
	add,
	clamp,
	cross,
	dot,
	length,
	scale,
	smoothstep,
	sub,
	type Vec3
} from '../math';
import { pointAt, sampledPath, tangentAt, type Path } from '../mission/path';
import { lookRotation } from '../mission/sequencer';

/**
 * The way into Macross City the fighter comes in through, and every wave
 * after it: the opening high on the hold's -x end wall, shut by doors between
 * waves (#594, arrival/wall), or, with `?entry=ceiling`, the torn hole in the
 * ceiling it was before (#215, arrival/ceiling).
 */
export interface CeilingBreach {
	/** Which it is; absent, the ceiling's hole. */
	readonly kind?: 'ceiling' | 'wall';
	/** Its centre, on the ceiling plate's underside or on the end wall's face. */
	readonly hole: Vec3;
	/**
	 * Half its size on each axis: the ceiling's along x and z (y 0), the wall's
	 * along y and z (x 0). The torn edge wanders about this.
	 */
	readonly half: { readonly x: number; readonly y?: number; readonly z: number };
	/** Unit, horizontal: the way the fighter leaves it, toward the window wall. */
	readonly heading: Vec3;
}

/** Whether the way in is the opening high on the end wall (#594). */
export const throughWall = (breach: CeilingBreach): boolean => breach.kind === 'wall';

/**
 * Taste call (taste:pacing), every number a guess, cheap to change. Distances
 * are metres along the route; the route is the same at any speed, only quicker
 * or slower.
 */
export const ARRIVAL = {
	/** Route from its start, above the ceiling, to the hole. */
	lead: 110,
	/** The whole route, start to level flight. */
	length: 440,
	/** The dive through the hole, degrees below level, eased out to level by the end. */
	dive: 50,
	/** The craft's speed on the way down: the speed it came in at, within these. */
	speed: [120, 180] as const,
	/** The black holds this long after the city is up, then lifts over `fadeMs`. */
	coverMs: 250,
	fadeMs: 450,
	/** The stick comes back over this long, from none to all of it. */
	handoverMs: 900,
	/** The sink gravity takes over with (m/s): the craft settles out of it. */
	settleFall: 12,
	/** Where the camera stands to watch: ahead of the hole, to one side, below it. */
	vantage: { ahead: 95, side: 45, below: 115 },
	/** Route span over which the aim moves from the hole onto the fighter. */
	aim: [60, 140] as const,
	/** Route span over which the camera swings round into the chase seat. */
	pivot: [230, 410] as const,
	/**
	 * Through the wall (#594): level through the opening and `glide` metres on,
	 * still the flight from outside; then gravity bends the nose down, at most
	 * `dive` degrees, and it eases out level over the roofs by the route's end.
	 * The camera watches from further down the hold and less far below.
	 */
	wall: {
		glide: 40,
		dive: 28,
		vantage: { ahead: 160, side: 55, below: 75 }
	}
} as const;

/** In a world of several, the least time between two craft on the same way in, ms (#2215, #2424). */
export const ARRIVAL_GAP_MS = 2000;

export type ArrivalPhase = 'descent' | 'handover' | 'flight';

export interface Arrival {
	readonly phase: ArrivalPhase;
	/** Time since the arrival began, its black included. */
	readonly ms: number;
	/** Time in the current phase. */
	readonly phaseMs: number;
	readonly path: Path;
	/** Arc length covered along `path`. */
	readonly travelled: number;
	/** Metres/second on the way down. */
	readonly speed: number;
	/** Multiplayer joiners arrive without the black cover (#2215). */
	readonly noCover?: boolean;
}

/** The dive angle at arc length `s`: steady through the hole, eased to level after. */
function diveAt(s: number): number {
	const dive = (ARRIVAL.dive * Math.PI) / 180;
	return dive * (1 - smoothstep(ARRIVAL.lead, ARRIVAL.length, s));
}

/**
 * Through the wall (#594): level through the opening and on, then the nose
 * falls as gravity takes it, steepest past halfway, and comes back up level.
 */
function wallDiveAt(s: number): number {
	const from = ARRIVAL.lead + ARRIVAL.wall.glide;
	const t = clamp((s - from) / (ARRIVAL.length - from), 0, 1);
	return ((ARRIVAL.wall.dive * Math.PI) / 180) * Math.sin(Math.PI * t) ** 1.5;
}

const ROUTE_STEP = 2;

/**
 * The route down: from above the ceiling, through the hole's centre, out
 * level over the roofs; or from behind the end wall, level through the
 * opening's centre, then down in an arc and out level over the roofs (#594).
 */
export function arrivalRoute(breach: CeilingBreach): Path {
	const h = breach.heading;
	const dive = throughWall(breach) ? wallDiveAt : diveAt;
	const along = (s: number) => {
		const a = dive(s);
		return add(scale(h, Math.cos(a)), { x: 0, y: -Math.sin(a), z: 0 });
	};
	// Backwards from the hole to the start: the dive is steady over the lead
	// (level, through the wall).
	const start = sub(breach.hole, scale(along(0), ARRIVAL.lead));
	const samples: Vec3[] = [start];
	let p = start;
	for (let s = 0; s < ARRIVAL.length; s += ROUTE_STEP) {
		const ds = Math.min(ROUTE_STEP, ARRIVAL.length - s);
		p = add(p, scale(along(s + ds / 2), ds));
		samples.push(p);
	}
	return sampledPath(samples);
}

function placed(path: Path, s: number, speed: number): FlightState {
	return {
		position: pointAt(path, s),
		orientation: lookRotation(tangentAt(path, s)),
		speed
	};
}

/** The arrival at its start, under the black (unless `noCover`), and the craft on the route's first point. */
export function createArrival(
	breach: CeilingBreach,
	entrySpeed: number,
	options?: { readonly noCover?: boolean }
): { arrival: Arrival; craft: FlightState } {
	const path = arrivalRoute(breach);
	const speed = clamp(entrySpeed, ARRIVAL.speed[0], ARRIVAL.speed[1]);
	return {
		arrival: {
			phase: 'descent',
			ms: 0,
			phaseMs: 0,
			path,
			travelled: 0,
			speed,
			...(options?.noCover ? { noCover: true } : {})
		},
		craft: placed(path, 0, speed)
	};
}

/**
 * The arrival as it stands once it is done (#392, the chase test start): the
 * craft level at the route's end, the stick its own, the black gone. What a
 * real arrival reaches after the descent and the handover.
 */
export function finishArrival(
	breach: CeilingBreach,
	entrySpeed: number
): { arrival: Arrival; craft: FlightState } {
	const { arrival } = createArrival(breach, entrySpeed);
	const ms = ARRIVAL.coverMs + ARRIVAL.fadeMs + arrival.path.total / arrival.speed;
	return {
		arrival: { ...arrival, phase: 'flight', ms, phaseMs: 0, travelled: arrival.path.total },
		craft: placed(arrival.path, arrival.path.total, arrival.speed)
	};
}

/**
 * One fixed step. On the way down the craft is on the route; once it is
 * level the run flies it, and this only keeps time for the handover.
 */
export function stepArrival(
	arrival: Arrival,
	craft: FlightState,
	dtMs: number
): { arrival: Arrival; craft: FlightState } {
	const ms = arrival.ms + dtMs;
	const phaseMs = arrival.phaseMs + dtMs;
	switch (arrival.phase) {
		case 'descent': {
			const travelled = arrival.travelled + (arrival.speed * dtMs) / 1000;
			const s = Math.min(travelled, arrival.path.total);
			const next = { ...arrival, ms, phaseMs, travelled: s };
			const at = placed(arrival.path, s, arrival.speed);
			return travelled < arrival.path.total
				? { arrival: next, craft: at }
				: { arrival: { ...next, phase: 'handover', phaseMs: 0 }, craft: at };
		}
		case 'handover':
			return {
				arrival:
					phaseMs < ARRIVAL.handoverMs - EPSILON_MS
						? { ...arrival, ms, phaseMs }
						: { ...arrival, ms, phase: 'flight', phaseMs: 0 },
				craft
			};
		case 'flight':
			return { arrival: { ...arrival, ms, phaseMs }, craft };
	}
}

/** Whether the craft is on the route: no flight model, no collision, no stick. */
export function onRoute(arrival: Arrival | null): boolean {
	return arrival?.phase === 'descent';
}

/**
 * Whether the arrival is over for the camera (#1478): none, or the craft off
 * its route. A run that came in keeps its arrival in `'flight'` to the end
 * (`stepArrival` only keeps time there), so `!run.arrival` is never true in
 * it: the city's camera clip gated on that (#864, #954, #1401) was off in
 * every run but a `?biome=city` debug start, and the eye left the hold.
 */
export function arrivalOver(arrival: Arrival | null): boolean {
	return !onRoute(arrival);
}

/** How much of the stick is the player's: none on the way down, all of it once handed over. */
export function controlWeight(arrival: Arrival): number {
	if (arrival.phase === 'descent') return 0;
	if (arrival.phase === 'flight') return 1;
	return smoothstep(0, ARRIVAL.handoverMs, arrival.phaseMs);
}

/** The black over the screen, 1 to 0: it holds, then lifts. Always 0 when `noCover` is set (#2215). */
export function arrivalCover(arrival: Arrival): number {
	if (arrival.noCover) return 0;
	return 1 - clamp((arrival.ms - ARRIVAL.coverMs) / ARRIVAL.fadeMs, 0, 1);
}

const UP: Vec3 = { x: 0, y: 1, z: 0 };

/** Where the camera stands to watch the fighter come in. */
export function vantage(breach: CeilingBreach): Vec3 {
	const side = cross(UP, breach.heading);
	const {
		ahead,
		side: across,
		below
	} = throughWall(breach) ? ARRIVAL.wall.vantage : ARRIVAL.vantage;
	return add(add(add(breach.hole, scale(breach.heading, ahead)), scale(side, across)), {
		x: 0,
		y: -below,
		z: 0
	});
}

const unit = (v: Vec3) => scale(v, 1 / (length(v) || 1));

/** Unit vectors a to b by `t`, the short way round a sphere. */
function slerpDir(a: Vec3, b: Vec3, t: number): Vec3 {
	const d = clamp(dot(a, b), -1, 1);
	const angle = Math.acos(d);
	if (angle < 1e-6) return b;
	if (Math.PI - angle < 1e-3) return unit(add(scale(a, 1 - t), scale(b, t)));
	const s = Math.sin(angle);
	return add(scale(a, Math.sin((1 - t) * angle) / s), scale(b, Math.sin(t * angle) / s));
}

/**
 * The scripted camera on the way down; null once the chase camera has it.
 * `seat` is the chase seat for this pose (core/camera/chase, undamped): the
 * swing ends exactly there, so the chase camera takes over without a cut.
 *
 * It stands below the hole looking up at it; as the fighter breaks through,
 * the aim moves onto it; then the eye swings round the fighter (an orbit, at
 * a radius going from the vantage's to the seat's) into the seat.
 */
export function arrivalCamera(
	arrival: Arrival,
	breach: CeilingBreach,
	pose: FlightState,
	seat: ChaseView
): ChaseView | null {
	if (arrival.phase !== 'descent') return null;
	const s = arrival.travelled;
	const p = pose.position;
	const aim = smoothstep(ARRIVAL.aim[0], ARRIVAL.aim[1], s);
	const swing = smoothstep(ARRIVAL.pivot[0], ARRIVAL.pivot[1], s);
	const fixed = vantage(breach);
	const from = sub(fixed, p);
	const to = sub(seat.eye, p);
	const dir = slerpDir(unit(from), unit(to), swing);
	const radius = length(from) + (length(to) - length(from)) * swing;
	const eye = swing >= 1 ? seat.eye : add(p, scale(dir, radius));
	const look = add(breach.hole, scale(sub(p, breach.hole), aim));
	const target = add(look, scale(sub(seat.target, look), swing));
	const up = unit(add(scale(UP, 1 - swing), scale(seat.up, swing)));
	return { eye, target, up, boomOrientation: pose.orientation };
}

/**
 * The arrival is how the game plays (#302, David's verdict on #215): the run
 * goes on through the breach into Macross City. Debug words: `?arrival=off`
 * for #200's cut to black, and `?autopilot=off`, which takes the way in with
 * it; `?arrival=on` turns both back on.
 */
export function pickArrival(search: string): boolean {
	const params = new URLSearchParams(search);
	const said = (key: string) => params.get(key)?.trim().toLowerCase();
	const arrival = said('arrival');
	if (arrival === 'on') return true;
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return arrival !== 'off' && said('autopilot') !== 'off';
}
