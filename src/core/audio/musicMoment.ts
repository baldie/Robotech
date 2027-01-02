/**
 * Picks which music moment fits the run right now (#3719, #3471).
 *
 * Pure, engine-free state machine stepped on the 60 Hz sim tick (`STEP_MS`).
 * Reads only core's state and `RunStep` events; changes no gameplay rules,
 * keeps zero hidden knowledge about Invid the player could not see or hear,
 * prevents flicker through per-Invid memory and calm-down hysteresis, lets
 * danger win immediately, and runs per-player so co-op teammates each hear
 * their own moment.
 *
 * Adding a new moment (one that plays over the soundtrack on a clock of its own,
 * as `earthHallucination` does from `ui/hallucinationAudio.ts`, needs only step 1):
 * 1. Add its entry to `MUSIC_MOMENTS` in `./customMusic`.
 * 2. Add its rank to `LOOP_RANK` (if looping) and its condition in
 *    `desiredEarthLoop` (or `stepEarthOneshot` if one-shot) below.
 *
 * Taste call (taste:audio): ranges, threat thresholds, memory and calm-down
 * hold timings are guesses, not yet heard by David.
 */
import type { Biome } from '../city/pick';
import { inArmour } from '../drive/armour';
import { buried, SCOUT, scoutUp, TROOPER_SIZE, type Scout } from '../earth/scout';
import { clearLine } from '../guide/alert';
import type { RoamWorld } from '../guide/roam';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';
import { NO_LINGER, stepHiveLinger, type HiveLinger } from './hiveMusic';
import { MUSIC_MOMENT_BY_ID, type MusicMomentId } from './customMusic';

export const MUSIC_MOMENT_TUNING = {
	/** Max sight distance (m) for line-of-sight perception of an Invid. */
	sightRange: { scout: 120, heavy: 160 },
	/**
	 * Close proximity (m) where an Invid's footsteps, ground tremors, engine hum
	 * or red window-peeking cone are perceivable without direct line of sight.
	 * Never reveals a distant Invid hidden behind buildings.
	 */
	hearRange: { ground: 22, enforcer: 50, royalAloft: 70, royalGround: 35, peek: 45 },
	/** Once perceived, an Invid stays remembered this long (ms) if it ducks out of sight. */
	knownMemoryMs: 8000,
	/** A remembered Invid that leaves past this distance (m) out of sight is forgotten. */
	forgetRange: 150,
	/** Sustained calmer state (ms) required before stepping down to a calmer loop. */
	deescalateMs: 6000,
	/** Recent weapon fire / blast (ms) keeps battle active when fighting on foot. */
	combatMemoryMs: 6000,
	/** Weighted known Invid threat to enter and leave `earthDanger` (hysteresis). */
	dangerEnter: 8,
	dangerExit: 5,
	/** Nearby downed Invid within `triumphWindowMs` needed for `earthTriumph`. */
	triumphKills: 2,
	triumphWindowMs: 8000,
	triumphCooldownMs: 15_000,
	/** Max distance (m) from this player for a downed Invid to count toward their triumph. */
	triumphRange: 130
} as const;

export type MusicMomentTuning = typeof MUSIC_MOMENT_TUNING;

/**
 * Intensity rank for continuous looping moments. Higher ranks escalate
 * immediately ("danger wins"); lower ranks wait out `deescalateMs` ("no flicker").
 */
const LOOP_RANK: Readonly<Partial<Record<MusicMomentId, number>>> = {
	start: 0,
	earthCalm: 0,
	cityIntruders: 1,
	earthStealth: 1,
	earthBattle: 2,
	earthDanger: 3
};

export interface MusicMomentState {
	/** Last sim clock seen (ms); a backwards jump resets state for a new run. */
	readonly clockMs: number;
	/** Continuous looping moment that currently fits the run. */
	readonly loop: MusicMomentId;
	/** Active one-shot moment (e.g. new wave, triumph, wave complete), or null. */
	readonly oneshot: MusicMomentId | null;
	/** Monotonic counter incremented each time a one-shot fires. */
	readonly oneshotSeq: number;
	/** Moment that should be playing right now (`oneshot ?? loop`). */
	readonly active: MusicMomentId;
	/** Consecutive ms spent wanting a calmer loop than `loop`. */
	readonly deescalateMs: number;
	/** Sim clock (ms) until which this player still remembers each perceived Invid id. */
	readonly knownUntil: Readonly<Record<number, number>>;
	/** Sim clock (ms) until which recent on-foot combat keeps `earthBattle` active. */
	readonly combatUntilMs: number;
	/** Recent sim clock timestamps (ms) of nearby downed Invid for `earthTriumph`. */
	readonly recentDownMs: readonly number[];
	/** Sim clock (ms) when `earthTriumph` last fired. */
	readonly lastTriumphMs: number;
	/** How long this player has been about the Invid hive (#4520). */
	readonly linger: HiveLinger;
}

/** The moments that are battle, in any biome: they crossfade (#4101, `./musicMix`). */
const BATTLE: ReadonlySet<MusicMomentId> = new Set<MusicMomentId>([
	'cityIntruders',
	'earthNewWave',
	'earthBattle',
	'earthDanger',
	'earthTriumph'
]);

/** Whether `state` calls for battle music. */
export const inBattle = (state: Pick<MusicMomentState, 'loop' | 'active'>): boolean =>
	BATTLE.has(state.active) || BATTLE.has(state.loop);

/** Whether the battle's music should give way to the Invid's song at their hive (#4520). */
export const hiveTakesOver = (state: MusicMomentState): boolean =>
	state.linger.on && inBattle(state);

export const MUSIC_MOMENT_IDLE: MusicMomentState = {
	clockMs: -1,
	loop: 'start',
	oneshot: null,
	oneshotSeq: 0,
	active: 'start',
	deescalateMs: 0,
	knownUntil: {},
	combatUntilMs: -Infinity,
	recentDownMs: [],
	lastTriumphMs: -Infinity,
	linger: NO_LINGER
};

export interface MusicMomentContext {
	readonly biome: Biome;
	readonly run: Run;
	readonly step: RunStep;
	readonly rules: Pick<RunRules, 'invid' | 'scouts' | 'waves' | 'hive'>;
	readonly stepMs?: number;
}

export interface MusicPlayback {
	/** The moment whose track was chosen, or null when falling back to game default / silence. */
	readonly momentId: MusicMomentId | null;
	/** Override URL to play, or null for the game's built-in soundtrack (silent today). */
	readonly url: string | null;
	/** Whether the chosen track should loop (`false` for one-shot moments). */
	readonly loop: boolean;
	/** True when `state.oneshot` had no track available and can be cleared immediately. */
	readonly oneshotUnfilled: boolean;
}

const dist3 = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function playerPosition(run: Run): Vec3 {
	if (run.drive) return { x: run.drive.x, y: run.drive.y, z: run.drive.z };
	if (run.foot) return run.foot.position;
	return run.craft.position;
}

function playerEye(run: Run): Vec3 {
	const p = playerPosition(run);
	return { x: p.x, y: p.y + 1.6, z: p.z };
}

/** Eye heights (m) above feet, matching `earth/{scout,soldier,trooper,enforcer,royal}` without pulling those AI modules into the boot chunk. */
const INVID_EYE = {
	scout: SCOUT.eye,
	soldier: 2.05,
	shockTrooper: TROOPER_SIZE.y * 0.65,
	enforcer: 7.5,
	royalCommand: 7.4
} as const;

function invidEye(s: Scout): Vec3 {
	const up = s.kind ? INVID_EYE[s.kind] : INVID_EYE.scout;
	return { x: s.position.x, y: s.position.y + up, z: s.position.z };
}

function hearRangeOf(s: Scout, t: MusicMomentTuning): number {
	if (s.kind === 'enforcer') return t.hearRange.enforcer;
	if (s.kind === 'royalCommand') {
		return s.position.y > 4 ? t.hearRange.royalAloft : t.hearRange.royalGround;
	}
	return t.hearRange.ground;
}

function sightRangeOf(s: Scout, t: MusicMomentTuning): number {
	return s.kind === 'enforcer' || s.kind === 'royalCommand'
		? t.sightRange.heavy
		: t.sightRange.scout;
}

/** Whether THIS player can legitimately see, hear or feel `s` right now (never reveals hidden distant Invid). */
export function canPerceiveInvid(
	s: Scout,
	from: Vec3,
	eye: Vec3,
	sight: RoamWorld | undefined,
	t: MusicMomentTuning = MUSIC_MOMENT_TUNING
): boolean {
	if (!scoutUp(s) || buried(s)) return false;
	const d = dist3(from, s.position);
	// A Scout peeking into a house casts its red searching-eye cone through the windows.
	if (s.mind.peek !== undefined && d <= t.hearRange.peek) return true;
	if (d <= hearRangeOf(s, t)) return true;
	if (d > sightRangeOf(s, t)) return false;
	return !sight || clearLine(sight, eye, invidEye(s));
}

/** Threat weight of a single known Invid for `earthDanger` ("Lots of powerful Invid around"). */
export function invidThreat(s: Scout): number {
	switch (s.kind) {
		case 'enforcer':
			return 5;
		case 'royalCommand': {
			// Black Battloids (#4359, #4360) are weaker than Sera/Corg; from wave 17 Battloids climb with `edge`.
			const base = s.royal?.hue === 'black' ? 4 : 5;
			return base + Math.min(2, (s.edge ?? 0) * 0.25);
		}
		case 'shockTrooper':
			return 3;
		case 'soldier':
			return 2;
		default:
			return (s.edge ?? 0) >= 5 ? 1.5 : 1;
	}
}

function playerFiredOnEarth(step: RunStep): boolean {
	return (
		!!step.blaster?.shot ||
		!!step.armour?.shot ||
		!!step.armour?.slash ||
		(step.armour?.launched ?? 0) > 0 ||
		(step.mines?.blew?.length ?? 0) > 0
	);
}

function desiredEarthLoop(
	currentLoop: MusicMomentId,
	knownThreat: number,
	knownCount: number,
	armoured: boolean,
	fightingWave: boolean,
	inCombat: boolean,
	t: MusicMomentTuning
): MusicMomentId {
	const inDanger =
		currentLoop === 'earthDanger' ? knownThreat > t.dangerExit : knownThreat >= t.dangerEnter;
	if (inDanger) return 'earthDanger';
	if ((armoured && (fightingWave || knownCount > 0)) || (knownCount > 0 && inCombat)) {
		return 'earthBattle';
	}
	if (knownCount > 0) return 'earthStealth';
	return 'earthCalm';
}

/** Clears the active one-shot when its audio finishes playing, returning to the fitting loop. */
export function finishMusicOneshot(state: MusicMomentState): MusicMomentState {
	if (state.oneshot === null) return state;
	return { ...state, oneshot: null, active: state.loop };
}

/**
 * Advances the active music moment by one 60 Hz sim tick.
 * Pure and deterministic: changes nothing in `run` or `step`.
 */
export function stepMusicMoment(
	prev: MusicMomentState,
	ctx: MusicMomentContext,
	t: MusicMomentTuning = MUSIC_MOMENT_TUNING
): MusicMomentState {
	const { biome, run, step, rules } = ctx;
	const stepMs = ctx.stepMs ?? STEP_MS;
	const clock = run.clock;
	const state = clock < prev.clockMs ? MUSIC_MOMENT_IDLE : prev;

	// Once the player is MIA or the run ended, hold the current loop steady and fire no new one-shots.
	if (run.death.mia !== null || run.waves?.over || run.waves?.quit) {
		return { ...state, clockMs: clock };
	}

	const onEarth = biome === 'earth' || !!rules.invid;
	const waveCleared = step.waves?.cleared !== null && step.waves?.cleared !== undefined;
	const waveBreached = step.waves?.breach !== null && step.waves?.breach !== undefined;

	// Non-Earth (space and Macross City): intruder waves loop during fighting; wave complete plays once on clear.
	if (!onEarth) {
		const fighting = run.waves?.phase === 'fighting';
		const nextLoop: MusicMomentId = fighting ? 'cityIntruders' : 'start';
		let oneshot = state.oneshot;
		let oneshotSeq = state.oneshotSeq;
		if (waveCleared) {
			oneshot = 'waveComplete';
			oneshotSeq++;
		} else if (waveBreached && oneshot === 'waveComplete') {
			oneshot = null;
		}
		return {
			...state,
			clockMs: clock,
			loop: nextLoop,
			oneshot,
			oneshotSeq,
			active: oneshot ?? nextLoop,
			deescalateMs: 0
		};
	}

	// Earth opening cutscene keeps `start` until #3471 wires `earthOpening` / `earthRide`.
	if (run.opening) {
		return {
			...state,
			clockMs: clock,
			loop: 'start',
			oneshot: null,
			active: 'start',
			deescalateMs: 0
		};
	}

	// Update which live Invid THIS player knows of (line of sight, close hearing/peeking, or short memory).
	const pos = playerPosition(run);
	const eye = playerEye(run);
	const linger = stepHiveLinger(state.linger, rules.hive?.at, pos, stepMs);
	const sight = rules.scouts?.world.sight;
	const nextKnown: Record<number, number> = {};
	let knownCount = 0;
	let knownThreat = 0;

	for (const s of run.scouts ?? []) {
		if (!scoutUp(s)) continue;
		const perceived = canPerceiveInvid(s, pos, eye, sight, t);
		let until = -1;
		if (perceived) {
			until = clock + t.knownMemoryMs;
		} else {
			const remembered = state.knownUntil[s.id];
			if (
				remembered !== undefined &&
				remembered > clock &&
				dist3(pos, s.position) <= t.forgetRange
			) {
				until = remembered;
			}
		}
		if (until > clock) {
			nextKnown[s.id] = until;
			if (!buried(s)) {
				knownCount++;
				knownThreat += invidThreat(s);
			}
		}
	}

	// Wave cleared on Earth: play `biome_wave_complete` once and settle loop cleanly to calm (unless guest Invid remain known).
	if (waveCleared) {
		const postLoop: MusicMomentId = knownCount > 0 ? 'earthStealth' : 'earthCalm';
		const oneshotSeq = state.oneshotSeq + 1;
		return {
			...state,
			clockMs: clock,
			loop: postLoop,
			oneshot: 'waveComplete',
			oneshotSeq,
			active: 'waveComplete',
			deescalateMs: 0,
			knownUntil: nextKnown,
			combatUntilMs: -Infinity,
			recentDownMs: [],
			linger
		};
	}

	const fightingWave = run.waves?.phase === 'fighting';
	const armoured = inArmour(run.drive) || step.armour?.change === 'up';
	const fired = playerFiredOnEarth(step);
	const combatUntilMs =
		fired && (fightingWave || knownCount > 0) ? clock + t.combatMemoryMs : state.combatUntilMs;
	const inCombat = clock < combatUntilMs;

	const desired = desiredEarthLoop(
		state.loop,
		knownThreat,
		knownCount,
		armoured,
		fightingWave,
		inCombat,
		t
	);

	// Escalation (and entering Earth play from `start`) happens immediately; de-escalation waits out `deescalateMs`.
	let nextLoop = state.loop;
	let deescalateMs = 0;
	const currentRank = LOOP_RANK[state.loop] ?? 0;
	const desiredRank = LOOP_RANK[desired] ?? 0;
	if (state.loop === 'start' || desired === state.loop || desiredRank >= currentRank) {
		nextLoop = desired;
	} else {
		deescalateMs = state.deescalateMs + stepMs;
		if (deescalateMs >= t.deescalateMs) {
			nextLoop = desired;
			deescalateMs = 0;
		}
	}

	// Track nearby downed Invid for `earthTriumph` ("Multiple downed Invid").
	const cutoff = clock - t.triumphWindowMs;
	const recentDownMs = state.recentDownMs.filter((ts) => ts >= cutoff);
	for (const at of step.scouts?.down ?? []) {
		if (dist3(pos, at) <= t.triumphRange) recentDownMs.push(clock);
	}

	let oneshot = state.oneshot;
	let oneshotSeq = state.oneshotSeq;
	let lastTriumphMs = state.lastTriumphMs;
	let nextDownMs = recentDownMs;

	// Danger wins over any sting, and a battle that begins under `waveComplete` ends it (#4101).
	if (nextLoop === 'earthDanger' || (nextLoop === 'earthBattle' && oneshot === 'waveComplete')) {
		oneshot = null;
	}

	// New wave of Invid (wave 2+).
	if (waveBreached && nextLoop !== 'earthDanger') {
		oneshot = 'earthNewWave';
		oneshotSeq++;
	} else if (
		nextDownMs.length >= t.triumphKills &&
		clock - lastTriumphMs >= t.triumphCooldownMs &&
		nextLoop !== 'earthDanger' &&
		oneshot !== 'waveComplete'
	) {
		oneshot = 'earthTriumph';
		oneshotSeq++;
		lastTriumphMs = clock;
		nextDownMs = [];
	}

	return {
		clockMs: clock,
		loop: nextLoop,
		oneshot,
		oneshotSeq,
		active: oneshot ?? nextLoop,
		deescalateMs,
		knownUntil: nextKnown,
		combatUntilMs,
		recentDownMs: nextDownMs,
		lastTriumphMs,
		linger
	};
}

/**
 * Resolves which audio URL and loop mode to hand to `soundtrack` for `state`.
 *
 * - For an active one-shot: plays it once if a player file (or game track)
 *   exists; otherwise leaves what plays today uninterrupted and sets
 *   `oneshotUnfilled: true` so the caller can clear the one-shot.
 * - For a continuous moment (`loop`; no track repeats since #4101): walks its `fallback` chain (ending at `start`),
 *   so a missing track gives way to `start` or a fallback that has audio,
 *   and with no folder picked returns `{ momentId: null, url: null, loop: true }`.
 */
export function resolveMusicPlayback(
	state: Pick<MusicMomentState, 'loop' | 'oneshot'>,
	urlFor: (id: MusicMomentId) => string | null,
	defaultUrlFor?: (id: MusicMomentId) => string | null
): MusicPlayback {
	const trackFor = (id: MusicMomentId): string | null => urlFor(id) ?? defaultUrlFor?.(id) ?? null;

	let oneshotUnfilled = false;
	if (state.oneshot !== null) {
		const url = trackFor(state.oneshot);
		if (url !== null) {
			return {
				momentId: state.oneshot,
				url,
				loop: MUSIC_MOMENT_BY_ID[state.oneshot].loop,
				oneshotUnfilled: false
			};
		}
		oneshotUnfilled = true;
	}

	const visited = new Set<MusicMomentId>();
	let cursor: MusicMomentId | undefined = state.loop;
	while (cursor && !visited.has(cursor)) {
		visited.add(cursor);
		const url = trackFor(cursor);
		if (url !== null) {
			return {
				momentId: cursor,
				url,
				loop: MUSIC_MOMENT_BY_ID[cursor].loop,
				oneshotUnfilled
			};
		}
		cursor = MUSIC_MOMENT_BY_ID[cursor].fallback;
	}

	return {
		momentId: null,
		url: null,
		loop: true,
		oneshotUnfilled
	};
}
