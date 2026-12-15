/**
 * The dead radio (#787): a stereo destroyed while it plays stays on its desk,
 * its PLAYING display cracked and stuttering (David, #819 C: dim, with
 * brief irregular bursts, a crack pattern over the glass), a thin plume of
 * smoke rising out of it for the rest of the run, so the player sees why the music stopped (David: "a
 * destroyed radio should show a radio with 'playing' sign off and smoke
 * coming out of it, instead of disappearing, unless the whole building has
 * come down").
 *
 * Its building fallen (#454, #581), it goes with the building, as before.
 * Nothing here touches the song or the Zentraedi it held (#449): only what
 * is drawn. Engine-free; render/city/cassetteView draws it.
 *
 * Standard; `?deadradio=off` is the kill switch: the stereo vanishes, as
 * before #787.
 *
 * Taste call (colour-lighting): the plume's size, rate, rise and tone are a
 * guess, not yet seen by David (Taste.md).
 */
import type { CassettePhase } from './cassette';
import {
	addEmitter,
	createSmokeSystem,
	stepSmoke,
	steadyRate,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem
} from '../smoke/system';

/** Whether the dead radio is on: anything but `?deadradio=off` (or 0, false). */
export function pickDeadRadio(search: string): boolean {
	const word = new URLSearchParams(search).get('deadradio')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return word !== 'off' && word !== '0' && word !== 'false';
}

/**
 * Capture only (#787): `?radioshow=dead` draws the stereo as destroyed, and
 * `?radioshow=playing` as playing, whatever the run's tape is doing. Only the
 * drawing: the song and the Zentraedi are the run's. Null without it.
 */
export function pickRadioShow(search: string): { phase: CassettePhase; played: boolean } | null {
	const word = new URLSearchParams(search).get('radioshow')?.trim().toLowerCase();
	if (word === 'dead') return { phase: 'silent', played: true };
	if (word === 'playing') return { phase: 'playing', played: true };
	return null;
}

/**
 * What the stereo shows: whether it stands, its PLAYING display lit, smoke
 * rising out of it, and its display cracked and flickering (#819).
 */
export interface StereoLook {
	readonly stereo: boolean;
	readonly display: boolean;
	readonly smoke: boolean;
	readonly cracked: boolean;
}

/**
 * The stereo this frame, by the tape's phase, whether the tape was ever put
 * on (`played`: a silent stereo that played was destroyed; one that never did
 * lost its tape with the record store, #531, and stands unharmed), and
 * whether its building has come down (`fallen`: it goes with it).
 *
 * `dead` false is the kill switch: silent, it is gone, as before #787.
 */
export function stereoLook(
	phase: CassettePhase,
	{
		played = false,
		fallen = false,
		dead = true
	}: { played?: boolean; fallen?: boolean; dead?: boolean } = {}
): StereoLook {
	if (fallen || (phase === 'silent' && !dead))
		return { stereo: false, display: false, smoke: false, cracked: false };
	const wrecked = phase === 'silent' && played;
	return { stereo: true, display: phase === 'playing', smoke: wrecked, cracked: wrecked };
}

/** The plume: thin, dark where it leaves the box, greying as it climbs, slow, indoors so almost no drift. */
export const RADIO_SMOKE: SmokeSpec = {
	life: [3.2, 4.4],
	size: [0.05, 0.42],
	sizeJitter: [0.8, 1.15],
	rise: 0.6,
	scatter: 0.1,
	drag: 1.5,
	spread: 0.05,
	wind: [0.05, 0.02],
	spin: 0.35,
	alpha: 0.6,
	fadeIn: 0.1,
	fadeOut: 0.5,
	tone: [0.9, 0.3],
	flame: false
};

export const DEAD_RADIO = {
	/** Puffs alive at most: two triangles each. */
	puffs: 14,
	/** Metres under the boombox's top the smoke leaves it: out of the deck, not off its lid. */
	sink: 0.08
} as const;

export interface RadioSmoke {
	readonly system: SmokeSystem;
	/** Puffs it can show at once. */
	readonly capacity: number;
	/**
	 * A frame at `now` (seconds, on any clock that runs forward): smoking out of
	 * `at` while `on`. Off, its puffs finish their lives; a clock gone back (a
	 * new run) lets every puff go at once.
	 */
	frame(
		on: boolean,
		at: { readonly x: number; readonly y: number; readonly z: number },
		now: number
	): void;
	/** Whether a puff is in the air. */
	readonly busy: boolean;
}

export function createRadioSmoke(rnd: () => number): RadioSmoke {
	const capacity = DEAD_RADIO.puffs;
	const system = createSmokeSystem(capacity, rnd);
	const life = (RADIO_SMOKE.life[0] + RADIO_SMOKE.life[1]) / 2;
	const plume: Emitter = addEmitter(system, RADIO_SMOKE, {
		at: { x: 0, y: 0, z: 0 },
		cap: capacity,
		rate: steadyRate(capacity, life, 0.9),
		on: false
	});
	let last = -Infinity;
	return {
		system,
		capacity,
		frame(on, at, now) {
			if (now < last) stepSmoke(system, Number.MAX_SAFE_INTEGER / 2, 0);
			const dt = now >= last && Number.isFinite(last) ? now - last : 0;
			last = now;
			plume.x = at.x;
			plume.y = at.y;
			plume.z = at.z;
			if (on && !plume.on) plume.carry = 1;
			plume.on = on;
			stepSmoke(system, now, dt);
		},
		get busy() {
			return system.liveCount > 0;
		}
	};
}

// --- The cracked display (#819 C, David) ------------------------------------

/** Its stutter (ms) and levels (0 dark, 1 as lit while it played): a guess, not yet seen by David. */
export const CRACKED = {
	/** The letters' level between bursts: a faint ghost of PLAYING. */
	dim: 0.12,
	/** Off within a burst: darker than the ghost. */
	off: 0.03,
	/** Time is cut into cycles this long; most hold one burst. */
	cycleMs: 2400,
	/** Share of cycles with a burst. */
	burstShare: 0.7,
	/** A burst lasts this long, least and most. */
	burstMs: [220, 520] as const,
	/** Within a burst, each slot this long is on or off. */
	slotMs: 55,
	/** Share of a burst's slots lit. */
	onShare: 0.55,
	/** The run's seed for the stutter. */
	seed: 787
} as const;

/** A hash of two integers to [0, 1): the same in every run, frame rate and machine. */
export function hash01(a: number, b: number): number {
	let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}

/**
 * How lit the cracked display's letters are at `clockMs` on the run's clock
 * (0-1): dim most of the time, with a brief irregular burst of on and off in
 * most cycles. A pure function of the clock and the seed: the render only
 * reads it.
 */
export function crackedLevel(clockMs: number, seed: number = CRACKED.seed): number {
	const c = CRACKED;
	const t = Math.max(0, clockMs);
	const cycle = Math.floor(t / c.cycleMs);
	if (hash01(seed, cycle * 3) >= c.burstShare) return c.dim;
	const length = c.burstMs[0] + (c.burstMs[1] - c.burstMs[0]) * hash01(seed, cycle * 3 + 1);
	const start = cycle * c.cycleMs + (c.cycleMs - length) * hash01(seed, cycle * 3 + 2);
	if (t < start || t >= start + length) return c.dim;
	const slot = Math.floor(t / c.slotMs);
	return hash01(seed ^ 0x5bd1e995, slot) < c.onShare ? 1 : c.off;
}

/** A crack: a line across the display's glass, in its own units (0-1 across, 0-1 up). */
export interface Crack {
	readonly x0: number;
	readonly y0: number;
	readonly x1: number;
	readonly y1: number;
}

/**
 * The crack pattern over the glass, the same every run: a few lines out of a
 * point of impact a little off centre, each kinked once, and short cross
 * cracks between them.
 */
export function crackPattern(seed: number = CRACKED.seed): Crack[] {
	const r = (i: number) => hash01(seed, 1000 + i);
	const hx = 0.32 + 0.36 * r(0),
		hy = 0.3 + 0.4 * r(1);
	const out: Crack[] = [];
	const rays = 6;
	const tips: { x: number; y: number }[] = [];
	for (let k = 0; k < rays; k++) {
		const a = ((k + 0.25 + 0.5 * r(10 + k)) / rays) * Math.PI * 2;
		// The glass is wide: the rays run long across it and short up it.
		const reach = 0.25 + 0.3 * r(20 + k);
		const mid = { x: hx + Math.cos(a) * reach * 0.5, y: hy + Math.sin(a) * reach * 1.6 };
		const bend = a + (r(30 + k) - 0.5) * 0.8;
		const tip = {
			x: mid.x + Math.cos(bend) * reach * 0.5,
			y: mid.y + Math.sin(bend) * reach * 1.6
		};
		out.push(
			{ x0: hx, y0: hy, x1: mid.x, y1: mid.y },
			{ x0: mid.x, y0: mid.y, x1: tip.x, y1: tip.y }
		);
		tips.push(mid);
	}
	// Cross cracks between neighbouring rays, near the impact.
	for (let k = 0; k < rays; k += 2) {
		const p = tips[k]!,
			q = tips[(k + 1) % rays]!;
		out.push({ x0: p.x, y0: p.y, x1: q.x, y1: q.y });
	}
	const clamp = (v: number) => Math.min(1, Math.max(0, v));
	return out.map((c) => ({ x0: clamp(c.x0), y0: clamp(c.y0), x1: clamp(c.x1), y1: clamp(c.y1) }));
}
