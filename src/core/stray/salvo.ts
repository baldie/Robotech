/**
 * A stray Zentraedi salvo (#262): a swarm that missed its target crosses the
 * player's patch of space once a run, about six seconds into free flight,
 * before the intruder's contact beat. Set dressing: it fires nothing at the
 * player and collides with nothing.
 *
 * Engine-free, so the schedule and the paths are tested in node. Paths are in
 * the craft's frame as it was when the salvo fired (x right, y up, z forward,
 * metres), and render/battle/stray.ts places that frame in the world and draws
 * them, mirroring `strayPoint` in its vertex shader.
 *
 * Each missile flies a quadratic curve from ahead-left and below to
 * ahead-right and above, its middle 150-300 m off the nose at the moment it
 * gets there, and winds a corkscrew of its own about that curve.
 */
import { seeded } from '../breach/random';
import type { MissionState } from '../mission/sequencer';
import type { Vec3 } from '../math';

/** `?stray=on`, or its Options switch (core/experiments.ts), turns it on. Off by default. */
export function pickStray(search: string): boolean {
	return new URLSearchParams(search).get('stray')?.trim().toLowerCase() === 'on';
}

/** Milliseconds into free flight that it fires: the contact beat comes at 12 s. */
export const STRAY_AT_MS = 6000;
/** Missiles in the salvo; a low-power device gets half. */
export const STRAY_COUNT = 10;
export const STRAY_COUNT_LOW = Math.ceil(STRAY_COUNT / 2);
/** Seconds a puff of smoke hangs after the missile has passed it. */
export const STRAY_SMOKE_LIFE = 2;
/** The nearest any missile comes to the craft, if it flies straight on: metres. */
export const STRAY_CLEARANCE = 100;

/** Whether the salvo fires between two consecutive mission steps (core/run.ts). */
export function strayDue(
	before: Pick<MissionState, 'phase' | 'phaseMs'>,
	after: Pick<MissionState, 'phase' | 'phaseMs'>
): boolean {
	return (
		before.phase === 'free-flight' &&
		after.phase === 'free-flight' &&
		before.phaseMs < STRAY_AT_MS &&
		after.phaseMs >= STRAY_AT_MS
	);
}

export interface StrayMissile {
	/** Seconds after the salvo fires that it launches, and its flight time. */
	readonly delay: number;
	readonly flight: number;
	/** Its curve: launch, control point and end, in the craft's frame. */
	readonly from: Vec3;
	readonly ctrl: Vec3;
	readonly to: Vec3;
	/** Two unit axes across the chord, which the corkscrew winds in. */
	readonly axisA: Vec3;
	readonly axisB: Vec3;
	/** The corkscrew: its radius at the middle (metres), its turns, and where they start. */
	readonly curlRadius: number;
	readonly curlTurns: number;
	readonly curlPhase: number;
}

export interface StrayOptions {
	/** The craft's speed when it fires, metres a second: the salvo leads it. */
	readonly speed: number;
	/** Half the missiles on a low-power device (devices/phone.ts isLowPower). */
	readonly lowPower: boolean;
	/** `prefers-reduced-motion`: the salvo stays, the corkscrews nearly straighten. */
	readonly reducedMotion: boolean;
}

/** Metres from the launch to the end, across the nose. */
const SPAN = 800;
/** Metres it climbs across the nose. */
const CLIMB = 120;
/** Metres nearer it ends than it starts: it sweeps in toward the player. */
const SWEEP = 160;

/**
 * The salvo for one run. A new seed each run, so a replay sees another; the
 * same seed always lays out the same salvo.
 */
export function generateStray(
	seed: number,
	{ speed, lowPower, reducedMotion }: StrayOptions
): StrayMissile[] {
	const rnd = seeded(seed ^ 0x262);
	const between = (lo: number, hi: number) => lo + (hi - lo) * rnd();
	// The salvo's middle: further out the faster the craft closes on it.
	const ahead = Math.min(between(170, 240) + 0.25 * speed, 280);
	const stagger = between(0.05, 0.08);
	const missiles: StrayMissile[] = [];
	for (let i = 0; i < STRAY_COUNT; i++) {
		const delay = i === 0 ? 0 : i * stagger + between(0, 0.04);
		const flight = between(2.6, 3);
		// Where the craft will be as this missile crosses, plus the gap.
		const mid: Vec3 = {
			x: between(-25, 25),
			y: between(-20, 20) - 35,
			z: speed * (delay + flight / 2) + ahead + between(-20, 20)
		};
		const half = SPAN / 2 + between(-30, 30);
		const from = { x: mid.x - half, y: mid.y - CLIMB / 2, z: mid.z + SWEEP / 2 };
		const to = { x: mid.x + half, y: mid.y + CLIMB / 2, z: mid.z - SWEEP / 2 };
		// Each its own bend, so the swarm fans and rejoins: the curve's middle is half of it.
		const ctrl = { x: mid.x, y: mid.y + between(-30, 50), z: mid.z + between(-30, 30) };
		const [axisA, axisB] = across(sub(to, from));
		const missile: StrayMissile = {
			delay,
			flight,
			from,
			ctrl,
			to,
			axisA,
			axisB,
			curlRadius: between(10, 22) * (reducedMotion ? 0.25 : 1),
			curlTurns: between(1.5, 3.2),
			curlPhase: rnd() * 2 * Math.PI
		};
		// The same salvo on every device; a low-power one keeps every other missile (STRAY_COUNT_LOW).
		if (!lowPower || i % 2 === 0) missiles.push(missile);
	}
	return missiles;
}

/**
 * Where a missile is at `u` (0 launch, 1 end) along its path, in the craft's
 * frame: the curve, plus the corkscrew, which is nothing at either end and
 * widest in the middle. Writes into `out` when given one.
 */
export function strayPoint(m: StrayMissile, u: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
	const a = (1 - u) * (1 - u),
		b = 2 * u * (1 - u),
		c = u * u;
	const swing = 4 * u * (1 - u) * m.curlRadius;
	const angle = 2 * Math.PI * m.curlTurns * u + m.curlPhase;
	const ca = Math.cos(angle) * swing,
		sa = Math.sin(angle) * swing;
	out.x = a * m.from.x + b * m.ctrl.x + c * m.to.x + ca * m.axisA.x + sa * m.axisB.x;
	out.y = a * m.from.y + b * m.ctrl.y + c * m.to.y + ca * m.axisA.y + sa * m.axisB.y;
	out.z = a * m.from.z + b * m.ctrl.z + c * m.to.z + ca * m.axisA.z + sa * m.axisB.z;
	return out;
}

/** Seconds from firing until the last trail has faded. */
export function strayLength(missiles: readonly StrayMissile[]): number {
	let last = 0;
	for (const m of missiles) last = Math.max(last, m.delay + m.flight);
	return last + STRAY_SMOKE_LIFE;
}

function sub(a: Vec3, b: Vec3): Vec3 {
	return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/** Two unit axes square to `d` and to each other. */
function across(d: Vec3): [Vec3, Vec3] {
	const n = Math.hypot(d.x, d.y, d.z);
	const ax = { x: d.x / n, y: d.y / n, z: d.z / n };
	// Across the chord and the craft's up; the chord is near level, never vertical.
	const up = Math.abs(ax.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
	const a = norm(cross(ax, up));
	return [a, cross(a, ax)];
}

function cross(a: Vec3, b: Vec3): Vec3 {
	return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function norm(a: Vec3): Vec3 {
	const n = Math.hypot(a.x, a.y, a.z);
	return { x: a.x / n, y: a.y / n, z: a.z / n };
}
