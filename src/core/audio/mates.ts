/**
 * The other players of a shared world, heard from where they are (#3034;
 * multiplayer spec section 7.4): their guns, their feet and their engines, by
 * the clips and levels this page's own have and the falloff of the city's foes.
 * Engine-free; src/ui/filmAudio.ts, stepAudio.ts and engineAudio.ts play it.
 *
 * What they did comes from the world's events (core/players/events
 * `Heard.mates`), their engines from their drawn poses.
 *
 * Taste call (taste:audio): the levels and ranges are guesses, not yet heard by
 * David.
 */
import { SPOOL_SECONDS } from '../exhaust/plume';
import { STEP_MS } from '../loop';
import { approach, clamp, length, sub, type Vec3 } from '../math';
import type { Pose } from '../net/mp/messages';
import type { PlayerId } from '../players/id';
import { CITY_DISTANCE } from './city';
import { engineMix } from './engine';
import { FILM_USES, filmGain, NEW_SFX, PLAYER_GUN } from './film';
import { foeFalloff, type FoePlay } from './foes';
import { intruderFalloff, voiceAt, type Ear } from './intruder';

export const MATES = {
	gun: {
		farthest: 900,
		/** One take of the pod's fire, s, and how soon the next may follow, ms: held down, they join. */
		takeS: 0.5,
		gapMs: 440,
		voices: { desktop: 4, lowPower: 2 }
	},
	/** A machine's foot; a step is `loud` of a landing. */
	step: { farthest: 500, gapMs: 120, loud: 0.7, voices: { desktop: 3, lowPower: 2 } },
	/** A pilot's foot: at full within `near` metres, half by `halfAt` more. */
	foot: { near: 2, halfAt: 8, farthest: 45 },
	engine: {
		/** Engines heard at once: the nearest. */
		most: 3,
		/** Full thrust by this speed, m/s, flying, and on its legs. */
		cruise: 240,
		legs: 60,
		/** Faster than this between two poses is a cut, m/s. */
		cut: 800
	}
} as const;

export type MateSoundKind = 'mateGun' | 'mateStep';

/** Something another player did that is heard, at `at`. */
export interface MateHeard {
	readonly kind: 'gun' | 'step' | 'landed' | 'foot';
	readonly who: PlayerId;
	readonly at: Vec3;
}

/** One sound to play, as a foe's is (ui/filmAudio `foes`). */
export type MatePlay = Omit<FoePlay, 'kind'> & { readonly kind: MateSoundKind };

/** A pilot's foot on the street, for the page's own footsteps to play (ui/stepAudio). */
export interface MateFoot {
	readonly at: Vec3;
	readonly gain: number;
	readonly pan: number;
}

/** When each player's guns and feet last sounded, ms, and how long their gun has fired on. */
export interface MateSoundState {
	readonly lastMs: Readonly<Record<string, number>>;
	readonly fired: Readonly<Record<PlayerId, number>>;
}
export const MATES_IDLE: MateSoundState = { lastMs: {}, fired: {} };

/** The pod's one steady take (core/audio/film PLAYER_GUN), and how much of it there is to walk through. */
const GUN = PLAYER_GUN.takes[0]!;
const SPAN_S = GUN.to - GUN.from - MATES.gun.takeS;

/** 0-1: a pilot's footstep's fall with distance. */
function footFalloff(d: number): number {
	const { near, halfAt, farthest } = MATES.foot;
	return d > farthest ? 0 : halfAt / (halfAt + Math.max(0, d - near));
}

/** What the others did at `nowMs`, heard from `ear`, and what plays of it. */
export function hearMates(
	state: MateSoundState,
	nowMs: number,
	heard: readonly MateHeard[],
	ear: Ear | null
): {
	readonly state: MateSoundState;
	readonly plays: readonly MatePlay[];
	readonly feet: readonly MateFoot[];
} {
	if (!ear || !heard.length) return { state, plays: [], feet: [] };
	const lastMs = { ...state.lastMs };
	const fired = { ...state.fired };
	const plays: MatePlay[] = [];
	const feet: MateFoot[] = [];
	for (const { kind, who, at } of heard) {
		const d = length(sub(at, ear.eye));
		const { pan } = voiceAt(at, ear);
		if (kind === 'foot') {
			const gain = footFalloff(d);
			if (gain > 0) feet.push({ at, gain, pan });
			continue;
		}
		const gun = kind === 'gun';
		const spec = gun ? MATES.gun : MATES.step;
		const fall = foeFalloff(d, spec.farthest);
		const key = `${who} ${gun ? 'gun' : 'step'}`;
		const since = nowMs - (lastMs[key] ?? -Infinity);
		if (fall <= 0 || since < spec.gapMs) continue;
		lastMs[key] = nowMs;
		const rate = 1 - CITY_DISTANCE.dullBy * Math.min(1, d / 200);
		if (gun) {
			// Fired on since the last take: this one goes on from where that one ends.
			const n = since < MATES.gun.takeS * 1000 ? (fired[who] ?? 0) + 1 : 0;
			fired[who] = n;
			plays.push({
				kind: 'mateGun',
				clip: GUN.clip,
				gain: filmGain(GUN.clip, FILM_USES.playerGun.lufs) * fall,
				pan,
				rate,
				offset: GUN.from + (((n * spec.gapMs) / 1000) % SPAN_S),
				duration: MATES.gun.takeS
			});
			continue;
		}
		const { clip, from } = NEW_SFX.footstep;
		const loud = kind === 'landed' ? 1 : MATES.step.loud;
		plays.push({
			kind: 'mateStep',
			clip,
			gain: filmGain(clip, FILM_USES.footfall.lufs) * fall * loud,
			pan,
			rate,
			offset: from
		});
	}
	return { state: { lastMs, fired }, plays, feet };
}

/** One of the others' engines this frame (ui/engineAudio `mates`). */
export interface MateEngine {
	readonly id: number;
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
}

export interface MateEngines {
	/** The nearest engines running, at most `most`, loudest first. */
	step(
		remotes: readonly { readonly id: number; readonly pose: Pose }[],
		ear: Ear | null,
		most?: number
	): readonly MateEngine[];
}

/** How hard the engine behind `pose` runs, 0-1, at `speed` m/s; null for none: a parked one is dark. */
function thrustOf({ body, form }: Pose, speed: number): number | null {
	if (body !== 'craft') return null;
	const { cruise, legs } = MATES.engine;
	// On its legs the engines idle under the walk, and lift it when it skates or hops.
	return clamp(speed / (form === 'fighter' ? cruise : legs), 0, 1);
}

export function createMateEngines(): MateEngines {
	let last = new Map<number, { readonly pose: Pose; readonly thrust: number }>();
	return {
		step(remotes, ear, most = MATES.engine.most) {
			const now: typeof last = new Map();
			const out: MateEngine[] = [];
			for (const { id, pose } of remotes) {
				const was = last.get(id);
				const dtMs = was ? (pose.tick - was.pose.tick) * STEP_MS : 0;
				let thrust = was?.thrust ?? 0;
				if (was && dtMs > 0) {
					const speed = (length(sub(pose, was.pose)) * 1000) / dtMs;
					// Faster than any craft: a cut, not flight.
					const target = speed > MATES.engine.cut ? thrust : (thrustOf(pose, speed) ?? 0);
					thrust = approach(thrust, target, dtMs, SPOOL_SECONDS);
				}
				now.set(id, { pose: dtMs > 0 || !was ? pose : was.pose, thrust });
				if (!ear || thrustOf(pose, 0) === null) continue;
				const mix = engineMix(thrust);
				const gain = mix.jetGain * intruderFalloff(length(sub(pose, ear.eye)));
				if (gain > 0) out.push({ id, gain, pan: voiceAt(pose, ear).pan, rate: mix.jetRate });
			}
			last = now;
			return out.sort((a, b) => b.gain - a.gain).slice(0, most);
		}
	};
}
