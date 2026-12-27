/**
 * Near misses (#3130): an enemy round that passes close to the player and does
 * not hit cracks past the ear. `stepNearMiss` follows each round the foes fired
 * along its line on the fixed tick, so the crack comes as the round goes by
 * where the player is by then; src/ui/nearMissAudio only plays what it says.
 * It reads the step and feeds nothing back, so the run is the same with it off.
 *
 * Taste call (taste:audio): heard and kept by David, every number in
 * NEAR_MISS with it (#3289). Engine-free.
 */
import { add, cross, dot, length, scale, sub, type Vec3 } from '../math';
import { segmentDistance, type DeathTuning } from '../death/death';
import type { RoamShot } from '../guide/roam';
import type { Ear } from './intruder';

export const NEAR_MISS = {
	/** Metres from the pilot's ear a round may pass and be heard (the ticket's 4). */
	footReach: 4,
	/** The same from the Veritech's middle: it is hit inside 7 (core/death `craftRadius`). */
	craftReach: 16,
	/** Never two cracks closer together than this, ms of sim time. */
	gapMs: 100,
	/** Cracks sounding at once, at most. */
	voices: 2,
	/** The closest pass's level, linear, and the share of it left at the edge of the reach. */
	gain: 0.5,
	edge: 0.35,
	/** How long one lasts, ms, and how far the ear hears the round travel in it, in passing distances. */
	lengthMs: 130,
	sweep: 6,
	/** How far to one side it may go: never wholly in one ear. */
	panWidth: 0.9
} as const;

/** The pilot's ear and middle over their soles, metres (core/death `pilotKiller`'s middle). */
const EAR_HEIGHT = 1.6;
const MIDDLE_HEIGHT = 0.9;

/** Whoever may be shot past: the pilot at their soles, or the machine at its middle. */
export interface Passed {
	readonly body: 'pilot' | 'machine';
	readonly at: Vec3;
}

interface Round {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly travelMs: number;
	readonly ageMs: number;
}

export interface NearMissState {
	/** The rounds still in the air that may yet pass. */
	readonly rounds: readonly Round[];
	/** Sim ms since the last crack; null before any. */
	readonly sinceMs: number | null;
}

export const NEAR_MISS_IDLE: NearMissState = { rounds: [], sinceMs: null };

/** One round going by. */
export interface NearMiss {
	/** From the player to where it came closest, metres. */
	readonly offset: Vec3;
	/** The way it was flying, unit length. */
	readonly along: Vec3;
	/** 1 brushing them, 0 at the edge of what is heard. */
	readonly close: number;
}

/**
 * One fixed step of `dtMs`: `fired` the foes' rounds of this step, `who` the
 * player where the step left them (null: nobody to hear it, so what flies is
 * forgotten). A round is heard where its flight comes closest to them, which
 * may be where it lands: a pod fires down from 13 m up, so what just misses a
 * pilot mostly strikes the street a few metres off. One that hits never
 * cracks. Of several in one step, the closest does.
 */
export function stepNearMiss(
	state: NearMissState,
	fired: readonly RoamShot[],
	who: Passed | null,
	death: Pick<DeathTuning, 'craftRadius' | 'footRadius'>,
	dtMs: number
): { readonly state: NearMissState; readonly miss: NearMiss | null } {
	const sinceMs = state.sinceMs === null ? null : state.sinceMs + dtMs;
	if (!who) return { state: { rounds: [], sinceMs }, miss: null };
	const pilot = who.body === 'pilot';
	const up = (metres: number): Vec3 => ({ x: who.at.x, y: who.at.y + metres, z: who.at.z });
	const ear = pilot ? up(EAR_HEIGHT) : who.at;
	const middle = pilot ? up(MIDDLE_HEIGHT) : who.at;
	const reach = pilot ? NEAR_MISS.footReach : NEAR_MISS.craftReach;
	const hits = pilot ? death.footRadius : death.craftRadius;

	const flying: Round[] = [...state.rounds];
	// A hit is decided as the round is fired (core/run `reckon`): so is what is not a miss.
	for (const s of fired)
		if (s.kind === 'pulse' && s.travelMs > 0 && segmentDistance(s.from, s.to, middle) > hits)
			flying.push({ from: s.from, to: s.to, travelMs: s.travelMs, ageMs: 0 });

	const rounds: Round[] = [];
	let best: NearMiss | null = null;
	for (const round of flying) {
		const line = sub(round.to, round.from);
		const whole = dot(line, line);
		if (whole < 1e-9) continue;
		const ageMs = round.ageMs + dtMs;
		const flown = Math.min(1, ageMs / round.travelMs);
		// Where along its flight it is closest to the player: 0 at the gun, 1 where it stops.
		const level = Math.min(1, dot(sub(ear, round.from), line) / whole);
		if (level <= 0) continue;
		if (level > flown) {
			rounds.push({ ...round, ageMs });
			continue;
		}
		const offset = sub(add(round.from, scale(line, level)), ear);
		const close = 1 - length(offset) / reach;
		if (close > 0 && (!best || close > best.close))
			best = { offset, along: scale(line, 1 / Math.sqrt(whole)), close };
	}
	const miss = best && (sinceMs ?? Infinity) >= NEAR_MISS.gapMs ? best : null;
	return { state: { rounds, sinceMs: miss ? 0 : sinceMs }, miss };
}

export interface CrackVoice {
	readonly gain: number;
	/** The crack's own share of it, 0..1: a round further off only whizzes. */
	readonly snap: number;
	/** StereoPannerNode pans in even steps over the sound, -1 (left) to 1 (right). */
	readonly pans: readonly number[];
}

/**
 * The crack as `ear` has it: which side is the camera's, but passed from the
 * player, not from the chase seat 32 m behind them. The round is swept past
 * slower than it flies (1100 m/s is over before an ear can follow it).
 */
export function crackVoice(miss: NearMiss, ear: Ear): CrackVoice {
	const side = cross(ear.up, sub(ear.target, ear.eye));
	const across = length(side);
	const right = across > 1e-9 ? scale(side, 1 / across) : { x: 0, y: 0, z: 0 };
	const reach = NEAR_MISS.sweep * Math.max(0.5, length(miss.offset));
	const pans = Array.from({ length: 9 }, (_, i) => {
		const at = add(miss.offset, scale(miss.along, reach * (i / 8 - 0.5)));
		return (NEAR_MISS.panWidth * dot(right, at)) / Math.max(1e-6, length(at));
	});
	return {
		gain: NEAR_MISS.gain * (NEAR_MISS.edge + (1 - NEAR_MISS.edge) * miss.close),
		snap: miss.close,
		pans
	};
}

/** `?nearmiss=off` (#3130, standard since #3289): `view`, the kill switch: the rounds go by unheard. */
export function pickNearMiss(search: string): boolean {
	const raw = new URLSearchParams(search).get('nearmiss')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
