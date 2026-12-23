/**
 * Air rushes out of a raid's hole (#2583): the city stands inside a spaceship,
 * so when a wave blasts through the hull its air goes out through the hole.
 * The blast's smoke is dragged back out into space, dust streaks and loose
 * sheets of paper race after it, the wind howls; then the emergency shutter
 * slams (core/waves/raid `shutterWanted`), the howl cuts dead and the last
 * sheets flutter down. Once the blast's smoke has cleared, a few thin wisps go
 * on being drawn out of the city through the hole (#2776), narrowing with the
 * gap between its closing leaves, until they seal.
 *
 * View only: it reads the run's raid and pushes nothing, neither the player
 * nor a foe. Everything drawn is a function of the effects' clock, the blast's
 * time, the shutter's and a seed, so the same raid looks the same twice.
 * Engine-free: render/boom bends its puffs by `bendPuff` and draws the wisps
 * (`wispPuff`) in the same smoke, render/arrival/
 * airRushView draws the streaks, src/ui/airRushAudio howls.
 *
 * Seen and kept by David on 2026-12-22 (pacing; #2669, Taste.md).
 */
import type { CeilingBreach } from '../arrival/arrival';
import { seamGap } from '../arrival/seam';
import type { BoomPuff } from '../boom/boom';
import { seeded } from '../breach/random';
import { clamp, dot, smoothstep, type Vec3 } from '../math';
import { RAID, type Raid } from './raid';

export const AIR_RUSH = {
	/** Dust streaks and sheets of paper at once, one quad each (core/city/fxBudget airRush). */
	streaks: { desktop: 40, lowPower: 16 },
	/** The share of them that is paper; the rest is dust. */
	paper: 0.45,
	/** Ms one takes from its start to out through the hole, shortest and longest. */
	travelMs: [1300, 2300] as const,
	/** The stream shows over this long once the hole opens, ms: the camera leaves the hole two seconds on. */
	gatherMs: 250,
	/** They pick up speed on the way: the distance covered goes as time to this power. */
	quicken: 1.7,
	/** Metres past the wall a streak is gone by. */
	beyond: 40,
	/** The smoke's pull out through the hole, m/s². */
	pull: 190,
	/** Smoke this far (m) into the hold from the hole, or past its rim, is out of the wind's reach. */
	reach: { into: 70, rim: 25 },
	/** Once out, the smoke thins away between these, metres behind the wall. */
	thin: [15, 110] as const,
	/** After the slam: the sheets left in the air flutter down this long, ms, thinning over the last of it. */
	flutterMs: 3800,
	/** ...falling this fast, m/s. */
	fall: 5,
	/** A streak is gone within this of the eye and whole past it, metres: never a sheet across the lens. */
	nearFade: [6, 20] as const
} as const;

/**
 * The wisps still drawn out once the blast's smoke has gone (#2776): each a
 * short string of puffs on one line to the hole, one after another, evenly
 * spread so one is always about to go through. Taste call (taste:pacing): a
 * guess, not yet seen by David.
 */
export const WISPS = {
	/** Wisps in the air at once, and the puffs strung along each. */
	count: { desktop: 4, lowPower: 3 },
	links: 9,
	/** One puff follows the next by this, ms. */
	linkMs: 24,
	/** A wisp's crossing, then its rest, ms: a new line each time round. */
	travelMs: 1700,
	cycleMs: 2000,
	/** The first sets off this long after the hole opens, ms, so they arrive as the blast's own smoke thins; they thicken over `easeMs`. */
	afterMs: 400,
	easeMs: 500,
	/** Metres into the hold they start, nearest and farthest, and past the wall they are gone by. */
	into: [60, 130] as const,
	beyond: 80,
	/** They pick up speed on the way, as the streaks do. */
	quicken: 1.5,
	/** Each puff's radius down the string, metres: a thin head, a body, a tail. */
	radii: [1, 1.7, 2.3, 2.7, 2.8, 2.6, 2.1, 1.6, 1] as const,
	alpha: 0.7,
	/** Their outline against a boom's: faint, so a string reads as one drift of smoke, not beads. */
	ink: 0.35,
	/** Sealed, what is still in the hold thins away over this, ms. */
	fadeMs: 350
} as const;

/** `?airrush=off` (render/arrival, main.ts; standard since #2669): `view`, the kill switch. */
export function pickAirRush(search: string): boolean {
	const raw = new URLSearchParams(search).get('airrush')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

export function airRushStreaks(lowPower: boolean): number {
	return AIR_RUSH.streaks[lowPower ? 'lowPower' : 'desktop'];
}

/** One raid's rush of air, its times on the effects' clock (ms). */
export interface AirRush {
	readonly seed: number;
	/** Which of the run's holes it goes out through. */
	readonly index: number;
	readonly hole: CeilingBreach;
	/** Where the wave's lead lands: some of the streaks come up its line. */
	readonly to: Vec3;
	/** The hole is open and the air goes from here... */
	readonly openAt: number;
	/** ...until its shutter has slammed; Infinity while it is still wanted open. */
	readonly stopAt: number;
	/** Its shutter's leaves start to close (#2776); Infinity while they stand open. */
	readonly shutsAt: number;
}

/**
 * The rush this frame, from the last frame's: one begins with each raid's
 * blast, and stops as its shutter, no longer `wanted` open, hits the bottom.
 * `wanted` is per open hole, as the shutters' own (absent: not open yet). A
 * run that no longer has the hole (a restart) has no rush. With the run `over`
 * its foes freeze in the hole and the shutter never shuts, so the air stops then.
 */
export function stepAirRush(
	prev: AirRush | null,
	raid: Raid | null | undefined,
	wanted: readonly boolean[],
	now: number,
	over = false
): AirRush | null {
	if (!raid) return null;
	const scene = raid.scene;
	const hole = scene && raid.holes[scene.hole];
	let rush = prev;
	// Gone with its run, or from a clock this run has not reached: a restart.
	if (
		rush &&
		(rush.seed !== raid.seed || !raid.holes[rush.index] || now < rush.openAt - RAID.openMs)
	)
		rush = null;
	if (hole && rush?.index !== scene.hole)
		rush = {
			seed: raid.seed,
			index: scene.hole,
			hole,
			to: scene.to,
			openAt: now - scene.ms + scene.openMs,
			stopAt: Infinity,
			shutsAt: Infinity
		};
	if (rush && over && now < rush.stopAt) rush = { ...rush, stopAt: now };
	if (rush && rush.stopAt === Infinity && wanted[rush.index] === false)
		rush = { ...rush, stopAt: now + RAID.shutMs, shutsAt: now };
	return rush;
}

/** Whether the air is going out now: the howl's gate. */
export function airRushing(rush: AirRush | null, now: number): boolean {
	return !!rush && now >= rush.openAt && now < rush.stopAt;
}

/** Whether anything of it may still show: the rush, then its last sheets coming down. */
export function airRushShows(rush: AirRush | null, now: number): boolean {
	return !!rush && now >= rush.openAt && now < rush.stopAt + AIR_RUSH.flutterMs;
}

const frac = (x: number) => x - Math.floor(x);

/** What of an explosion's puff the wind moves (core/boom BoomPuff, placed in the world). */
export interface Bendable {
	x: number;
	y: number;
	z: number;
	radius: number;
	alpha: number;
	readonly seed: number;
}

/**
 * Drags a puff of the explosion at `boomAt`, set off at `born`, back out
 * through the hole: faster and faster, narrowing to fit the opening, thinning
 * once outside. A boom out of the wind's reach, or set off after the slam, is
 * untouched; smoke still inside at the slam hangs where it got to.
 */
export function bendPuff(
	rush: AirRush,
	now: number,
	born: number,
	boomAt: Vec3,
	p: Bendable
): void {
	const s = Math.min(now, rush.stopAt) - Math.max(rush.openAt, born);
	if (s <= 0) return;
	const { hole: at, half, heading: h } = rush.hole;
	const u = half.z;
	const v = half.y ?? 0;
	const { reach, pull, thin } = AIR_RUSH;
	const from = { x: boomAt.x - at.x, y: boomAt.y - at.y, z: boomAt.z - at.z };
	if (
		Math.abs(dot(from, h)) > reach.into ||
		Math.abs(from.x * -h.z + from.z * h.x) > u + reach.rim ||
		Math.abs(from.y) > v + reach.rim
	)
		return;
	const r = { x: p.x - at.x, y: p.y - at.y, z: p.z - at.z };
	const into = r.x * h.x + r.z * h.z;
	const across = r.x * -h.z + r.z * h.x;
	// Each its own pace, so the cloud tears apart rather than sliding off whole.
	const dragged = 0.5 * pull * (0.6 + 0.8 * frac(p.seed * 7.31)) * (s / 1000) ** 2;
	const k = smoothstep(0, Math.max(20, into + 10), dragged);
	const along = into - dragged;
	const a = across * (1 - 0.55 * k);
	p.x = at.x + h.x * along - h.z * a;
	p.y = at.y + r.y * (1 - 0.55 * k);
	p.z = at.z + h.z * along + h.x * a;
	p.radius *= 1 - 0.45 * k;
	p.alpha *= 1 - smoothstep(thin[0], thin[1], -along);
}

/** How many wisps' puffs a tier draws at once, at most. */
export function wispPuffs(lowPower: boolean): number {
	return WISPS.count[lowPower ? 'lowPower' : 'desktop'] * WISPS.links;
}

/** A hash in [0, 1) of a wisp's crossing `n` and which of its numbers `k` is. */
const wispHash = (seed: number, n: number, k: number) =>
	frac(Math.sin((seed % 8191) * 0.7531 + n * 12.9898 + k * 78.233) * 43758.5453);

/**
 * Puff `i` of `total` of the wisps drawn out through the hole (#2776) at
 * `now`, written into `out`; false when it does not show. It heads for the
 * middle of the gap the closing leaves have left at its height and narrows
 * with it, so none goes through a leaf; sealed, whatever is still inside
 * thins away where it hangs.
 */
export function wispPuff(
	rush: AirRush,
	total: number,
	i: number,
	now: number,
	out: BoomPuff
): boolean {
	const W = WISPS;
	const after = Math.max(0, now - rush.stopAt);
	if (after >= W.fadeMs) return false;
	const link = i % W.links;
	const slot = Math.floor(i / W.links);
	const slots = total / W.links;
	const gone = Math.min(now, rush.stopAt) - rush.openAt - W.afterMs;
	const flown = gone - (slot / slots) * W.cycleMs - link * W.linkMs;
	if (flown < 0) return false;
	const lap = Math.floor(flown / W.cycleMs);
	const x = (flown - lap * W.cycleMs) / W.travelMs;
	if (x >= 1) return false;
	const n = lap * slots + slot + rush.index * 97;
	const rnd = (k: number) => wispHash(rush.seed, n, k);
	const { hole: at, half, heading: h } = rush.hole;
	const u = half.z;
	const v = half.y ?? 0;
	const from = W.into[0] + rnd(1) * (W.into[1] - W.into[0]);
	const into = from - (from + W.beyond) * x ** W.quicken;
	const outUp = (rnd(2) - 0.5) * 1.1 * v;
	const shut = clamp((now - rush.shutsAt) / RAID.shutMs, 0, 1);
	const gap = seamGap(shut, outUp, u, v);
	// Sealed, only what is clear of the leaves' face is left to see.
	if (gap.half <= 0 && into < 4) return false;
	const k = Math.max(0, into / from);
	const open = gap.half / u;
	// Wound a little about its line, less as the gap squeezes it.
	const sway = Math.sin((flown / 1000) * 7 + rnd(3) * 6.3) * 2 * Math.max(open, k);
	const outAcross = gap.middle + (rnd(4) - 0.5) * gap.half;
	const across = outAcross + ((rnd(5) - 0.5) * 120 - outAcross) * k + sway;
	const up = outUp + (-10 - rnd(6) * 60 - outUp) * k;
	out.x = at.x + h.x * into - h.z * across;
	out.y = at.y + up;
	out.z = at.z + h.z * into + h.x * across;
	out.radius = Math.min(
		W.radii[link]! * (0.8 + 0.5 * rnd(7)),
		gap.half * 0.45 + Math.max(0, into) * 0.5
	);
	out.alpha =
		W.alpha *
		smoothstep(0, W.easeMs, gone) *
		smoothstep(0, 0.25, x) *
		(1 - smoothstep(W.beyond * 0.35, W.beyond, -into)) *
		(1 - smoothstep(0, W.fadeMs, after));
	out.heat = 0;
	out.seed = (n * 1.7 + link * 2.4) % (Math.PI * 2);
	out.age = 0.2 + 0.5 * x;
	return out.alpha > 0.003 && out.radius > 0.05;
}

/** One streak's own numbers, fixed for its rush: its line to the hole and its look. */
export interface Streak {
	readonly paper: boolean;
	/** In the hole's frame: metres into the hold, across, and up, where it starts. */
	readonly into: number;
	readonly across: number;
	readonly up: number;
	/** ...and where in the opening it goes out. */
	readonly outAcross: number;
	readonly outUp: number;
	readonly travelMs: number;
	/** How far along its crossing it is as the hole opens, ms. */
	readonly startMs: number;
	/** Metres: a sheet's side; a dust streak's width. */
	readonly size: number;
	/** 0 to 1, its own turn. */
	readonly turn: number;
}

/**
 * The streaks of a rush. They start in three places: round the cutscene's
 * first stand (core/waves/raid `vantage`), so they pass the camera on their
 * way; along the wave's line down into the city, so they come at it as it
 * follows the lead; and in front of the hole. Those by the camera are small,
 * those far from it large enough to see.
 */
export function layStreaks(rush: AirRush, count: number): Streak[] {
	const rnd = seeded((rush.seed ^ Math.imul(rush.index + 1, 0x9e3779b1) ^ 0x2583) >>> 0);
	const { hole: at, half, heading: h } = rush.hole;
	const { vantage } = RAID;
	const to = { x: rush.to.x - at.x, y: rush.to.y - at.y, z: rush.to.z - at.z };
	const lead = {
		into: Math.max(60, to.x * h.x + to.z * h.z),
		across: to.x * -h.z + to.z * h.x,
		up: to.y
	};
	const out: Streak[] = [];
	for (let i = 0; i < count; i++) {
		const lane = i % 3;
		// Off its line by a ring, never on it: the camera is on the line.
		const ring = rnd() * Math.PI * 2;
		const off = 9 + rnd() * 30;
		const k = lane === 0 ? 1.15 + rnd() * 0.25 : 0.35 + rnd() * 0.4;
		const start =
			lane === 0
				? { into: vantage.ahead * k, across: vantage.side * k, up: -vantage.below * k }
				: lane === 1
					? { into: lead.into * k, across: lead.across * k, up: lead.up * k }
					: { into: 70 + rnd() * 150, across: (rnd() - 0.5) * 190, up: -rnd() * 110 };
		const paper = (i * 0.618) % 1 < AIR_RUSH.paper;
		const near = lane === 0;
		const [quick, slow] = AIR_RUSH.travelMs;
		const travelMs = quick + rnd() * (slow - quick);
		out.push({
			paper,
			into: start.into,
			across: start.across + Math.cos(ring) * off,
			up: start.up + Math.sin(ring) * off,
			outAcross: (rnd() - 0.5) * 1.3 * half.z,
			outUp: (rnd() - 0.5) * 1.3 * (half.y ?? 0),
			travelMs,
			// Spread over a whole crossing, so the stream is even from the first moment.
			startMs: rnd() * travelMs,
			size: paper ? (near ? 1.6 : 4) + rnd() * 1.4 : (near ? 0.5 : 1.5) + rnd() * 0.6,
			turn: rnd()
		});
	}
	return out;
}

/** A streak drawn: its centre, the way it goes, its speed (m/s), how solid (0 to 1), and how far it has turned (rad). */
export interface StreakPose {
	x: number;
	y: number;
	z: number;
	/** Unit, the way it goes. */
	dx: number;
	dy: number;
	dz: number;
	speed: number;
	alpha: number;
	spin: number;
}

export const createStreakPose = (): StreakPose => ({
	x: 0,
	y: 0,
	z: 0,
	dx: 1,
	dy: 0,
	dz: 0,
	speed: 0,
	alpha: 0,
	spin: 0
});

/** How far (m) after the slam a sheet coasts on, s: it stops short, then falls. */
const COAST_S = 0.12;

/**
 * Streak `s` of `rush` at `now`, written into `out`; false when it does not
 * show. While the air goes, it flies its line to the hole and out, again and
 * again; at the slam the dust is gone and a sheet still in the hold flutters
 * down from where it was.
 */
export function streakAt(rush: AirRush, s: Streak, now: number, out: StreakPose): boolean {
	const gone = Math.min(now, rush.stopAt) - rush.openAt;
	if (gone < 0) return false;
	const flown = gone + s.startMs;
	const after = Math.max(0, now - rush.stopAt);
	if (after > 0 && (!s.paper || after >= AIR_RUSH.flutterMs)) return false;
	const { hole: at, heading: h } = rush.hole;
	const u = frac(flown / s.travelMs);
	const total = s.into + AIR_RUSH.beyond;
	const into = s.into - total * u ** AIR_RUSH.quicken;
	// Its line narrows onto its place in the opening, then runs straight out.
	const k = Math.max(0, into / s.into);
	let across = s.outAcross + (s.across - s.outAcross) * k;
	let up = s.outUp + (s.up - s.outUp) * k;
	let deep = into;
	// Its velocity, m/s, in the hole's frame.
	const rate = (total * AIR_RUSH.quicken * u ** (AIR_RUSH.quicken - 1) * 1000) / s.travelMs;
	const lateral = into > 0 ? rate / s.into : 0;
	const vAcross = -(s.across - s.outAcross) * lateral;
	const vUp = -(s.up - s.outUp) * lateral;
	out.speed = Math.hypot(rate, vAcross, vUp);
	const n = out.speed || 1;
	out.dx = (-rate * h.x - vAcross * h.z) / n;
	out.dy = vUp / n;
	out.dz = (-rate * h.z + vAcross * h.x) / n;
	out.alpha =
		smoothstep(0, AIR_RUSH.gatherMs, gone) *
		smoothstep(0, 0.12, u) *
		(1 - smoothstep(0, AIR_RUSH.beyond, -into));
	out.spin = s.turn * Math.PI * 2 + (flown / 1000) * (5 + 6 * s.turn);
	if (after > 0) {
		// Out already, or under the shutter: it does not come back in.
		if (into < 2) return false;
		const t = after / 1000;
		const coast = COAST_S * (1 - Math.exp(-t / COAST_S));
		const ease = clamp(t / 0.6, 0, 1);
		const sway = Math.sin(t * 3.1 + s.turn * 6.3) - Math.sin(s.turn * 6.3);
		deep = Math.max(2, into - rate * coast);
		across += vAcross * coast + sway * 2.2 * ease;
		up += vUp * coast - AIR_RUSH.fall * (t - 0.3 * (1 - Math.exp(-t / 0.3)));
		out.speed = AIR_RUSH.fall;
		// The tumble dies with the wind, to a slow rock.
		out.spin += 1.5 * (1 - Math.exp(-t * 3)) + 0.5 * sway;
		out.alpha *= 1 - smoothstep(AIR_RUSH.flutterMs * 0.65, AIR_RUSH.flutterMs, after);
	}
	out.x = at.x + h.x * deep - h.z * across;
	out.y = at.y + up;
	out.z = at.z + h.z * deep + h.x * across;
	return out.alpha > 0.003;
}
