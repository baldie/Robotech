/**
 * The camera stays in space for the arrival cut-scene (#200, #343): as the
 * autopilot takes the fighter's controls, the chase eye lets go of it, eases
 * to a halt and holds there, out in front of the hull. The fighter flies on
 * away from it into the torn hole, and the doors close behind it in frame.
 *
 * The eye keeps the velocity it had when the hold began and sheds it
 * smoothly: its speed falls as (1 - t/T)^2, so it starts at the chase's own
 * speed (no snap) and meets rest with no jolt. The aim slides from the
 * fighter to the middle of the hole, and the camera's up from the fighter's
 * to the hull's, and the lens closes in, so the shot ends square on the
 * doors with the hull round them filling the frame.
 *
 * Engine-free: main.ts starts it from the chase view and asks for the view
 * each frame by the run's clock.
 */
import type { FlightState } from '../flight/model';
import { add, clamp, dot, length, rotateVector, scale, smoothstep, sub, type Vec3 } from '../math';
import type { Breach } from '../mission/breach';
import type { ChaseView } from './chase';

/**
 * Taste call (taste:pacing), a guess David has not seen yet: the longest
 * glide to rest, seconds. At the autopilot's 120 m/s the eye drifts 120 m
 * on before it stops, about 500 m out when the craft is taken at the cone's
 * 600 m: the hull face around the hole in frame.
 */
export const EASE_SECONDS = 3;
/** How long the aim takes to slide from the fighter to the hole, seconds. */
export const AIM_SECONDS = 2.5;
/**
 * Taste call (taste:pacing), a guess David has not seen yet: the lens closes
 * in as the eye settles, so the hole is framed as if from this far out,
 * metres, wherever the eye came to rest (never zooming out, at most
 * MAX_ZOOM). The hull face round the hole fills the frame and the doors read.
 */
export const FRAME_OUT = 260;
export const MAX_ZOOM = 2.2;
/** How long the lens takes to close in, seconds. */
export const ZOOM_SECONDS = 3.5;
/**
 * A hold that starts close in glides no nearer the portal plane than this,
 * metres out, so the doors are still seen whole...
 */
export const NEAR = 260;
/** ...unless it starts nearer still: then it keeps this share of the way it had left. */
export const KEEP = 0.7;

/** Where the eye let go and how it slows, decided once as the hold starts. */
export interface Hold {
	/** The eye as the hold began, world space. */
	readonly from: Vec3;
	/** Its velocity then, metres/second. */
	readonly velocity: Vec3;
	/** How long it takes to come to rest, seconds (0: it stops where it is). */
	readonly seconds: number;
	/** The run's clock when it began, ms. */
	readonly startMs: number;
	/** How far the lens closes in by the end (ChaseView.zoom). */
	readonly zoom: number;
}

/**
 * The hold for a chase view, decided once as it starts: the eye moves on as
 * the fighter did, and its glide is cut short only where the full one would
 * take it too near the hole.
 */
export function startHold(
	view: ChaseView,
	craft: FlightState,
	breach: Breach,
	nowMs: number
): Hold {
	const velocity = scale(rotateVector(craft.orientation, { x: 0, y: 0, z: 1 }), craft.speed);
	const speed = length(velocity);
	const out = dot(sub(view.eye, breach.center), breach.normal);
	if (speed < 1e-6) {
		return { from: view.eye, velocity, seconds: 0, startMs: nowMs, zoom: lens(view.eye, breach) };
	}
	const closing = -dot(velocity, breach.normal) / speed;
	let glide = (speed * EASE_SECONDS) / 3;
	if (closing > 1e-6) {
		const room = Math.max(out - NEAR, (1 - KEEP) * Math.max(out, 0));
		glide = Math.min(glide, room / closing);
	}
	const rest = add(view.eye, scale(velocity, glide / speed));
	return {
		from: view.eye,
		velocity,
		seconds: (3 * glide) / speed,
		startMs: nowMs,
		zoom: lens(rest, breach)
	};
}

/** The zoom that frames the hole from `eye` as if from FRAME_OUT away. */
function lens(eye: Vec3, breach: Breach): number {
	return clamp(length(sub(eye, breach.center)) / FRAME_OUT, 1, MAX_ZOOM);
}

/** The held eye at `nowMs`: where the glide has carried it. */
export function holdEye(hold: Hold, nowMs: number): Vec3 {
	if (hold.seconds <= 0) return hold.from;
	const t = Math.max(0, (nowMs - hold.startMs) / 1000);
	const left = 1 - clamp(t / hold.seconds, 0, 1);
	return add(hold.from, scale(hold.velocity, (hold.seconds * (1 - left * left * left)) / 3));
}

/**
 * The view held in space: the chase view's eye replaced, its aim and up eased
 * onto the hole. An optional `eyeOffset` carries the easing zoom's residual
 * offset smoothly down to zero so a zoomed chase never jumps when the hold starts (#4584).
 */
export function heldView(
	view: ChaseView,
	breach: Breach,
	hold: Hold,
	nowMs: number,
	eyeOffset?: Vec3
): ChaseView {
	const t = Math.max(0, (nowMs - hold.startMs) / 1000);
	const w = smoothstep(0, 1, clamp(t / AIM_SECONDS, 0, 1));
	const target = add(view.target, scale(sub(breach.center, view.target), w));
	const blended = add(scale(view.up, 1 - w), scale(breach.up, w));
	const n = length(blended);
	const up = n > 1e-3 ? scale(blended, 1 / n) : breach.up;
	const closing = smoothstep(0, 1, clamp(t / ZOOM_SECONDS, 0, 1));
	const zoom = 1 + (hold.zoom - 1) * closing;
	const baseEye = holdEye(hold, nowMs);
	const eye = eyeOffset ? add(baseEye, eyeOffset) : baseEye;
	return { ...view, eye, target, up, zoom };
}
