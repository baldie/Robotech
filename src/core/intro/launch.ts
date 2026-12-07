/**
 * The slice's opening (spec, "The slice, beat by beat", beats 1-3).
 *
 *   title -> deck -> launch -> flight
 *
 * Beat 1 is the title: the game waits, as long as it takes, for one launch
 * press (the diegetic input that also unlocks audio). Beat 2 holds a camera
 * move around the Veritech parked on the Prometheus's deck. Beat 3 throws it
 * down the deck on a catapult and hands over the step it clears the bow; from
 * there the mission sequencer runs free flight as it always has.
 *
 * Pure and stepped on fixed simulation steps, like the mission sequencer.
 * During the intro the craft is on rails: no flight model, no collision.
 */
import type { ChaseView } from '../camera/chase';
import { defaultGrazeTuning } from '../collision/graze';
import type { FlightState, Quat, Vec3 } from '../flight/model';
import { shipLength } from '../sdf1';

export type IntroPhase = 'title' | 'deck' | 'launch' | 'flight';

/**
 * Beats 1-3 open every run (#65, verdict A; Decisions/0010). `?intro=0` (or
 * `off`/`false`) skips straight to free flight: the fast reload for debugging
 * flight, which constitution §7 keeps cheap.
 */
export function introEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('intro')?.trim().toLowerCase();
	return raw !== '0' && raw !== 'off' && raw !== 'false';
}

export interface IntroTuning {
	/** Beat 2's camera move. Brief: establish scale, then go. */
	deckSeconds: number;
	/** Speed at the bow, m/s. The flight model's 50% throttle cruise is 120. */
	launchSpeed: number;
	/**
	 * Metres of deck between the parked craft and the bow: the takeoff run.
	 * David on #93: it started "right next to the edge". Clamped to the deck by
	 * catapultX.
	 */
	takeoffRun: number;
}

/**
 * Taste call: every value is a guess, cheap to change. The 350 m run takes
 * about 6 s at a constant pull to launchSpeed: long enough to feel the deck
 * go by under the hull, short enough that the first ten seconds do not drag.
 */
export const defaultIntroTuning: IntroTuning = {
	deckSeconds: 4,
	launchSpeed: 120,
	takeoffRun: 350
};

/** `?run=<metres>` sets the takeoff run, to try other starts on a phone (#93). */
export function pickIntroTuning(search: string): IntroTuning {
	// Blank or missing reads as unset: Number('') is 0, which would clamp to MIN_RUN.
	const raw = new URLSearchParams(search).get('run')?.trim();
	const run = raw ? Number(raw) : NaN;
	return Number.isFinite(run)
		? { ...defaultIntroTuning, takeoffRun: run }
		: { ...defaultIntroTuning };
}

/**
 * The Prometheus is the SDF-1's left arm (Canon.md). The model faces +X, so
 * its left is +Z: carrier 1011, whose collision proxy (src/core/collision/
 * sdf1.ts) spans x -395..-47, y -202..-118, z 114..245 at canon size, with the
 * island at x -360..-290. The deck runs bow-out along +X. Every figure is
 * scaled with the ship (SDF1_SCALE, #96).
 */
export const PROMETHEUS_DECK = {
	/** Top of the 1011 deck proxy. */
	top: shipLength(-118),
	/** Forward edge of the deck, and of the whole ship: nothing of the hull lies beyond it. */
	bowX: shipLength(-47),
	/** The island's forward face: the takeoff run starts in front of it. */
	islandX: shipLength(-290),
	/** Down the middle of the deck's main width (z 120..220). */
	z: shipLength(170)
} as const;

/** The shortest run catapultX allows. */
const MIN_RUN = 50;
/**
 * The chase seat, where the deck move ends and the throw is watched from: 32 m
 * behind the craft. Declared here because the island clearance depends on it.
 */
export const SEAT = { azimuth: Math.PI, radius: 32, height: 8, lift: 0 } as const;
/** Room kept between the island and the camera behind a craft parked at the longest run. */
const ISLAND_CLEARANCE = SEAT.radius + 10;

/** Where the craft parks: `takeoffRun` short of the bow, kept on the deck in front of the island. */
export function catapultX(tuning: IntroTuning): number {
	const longest = PROMETHEUS_DECK.bowX - PROMETHEUS_DECK.islandX - ISLAND_CLEARANCE;
	const run = Math.min(longest, Math.max(MIN_RUN, tuning.takeoffRun));
	return PROMETHEUS_DECK.bowX - run;
}

/** Clearance beyond the graze sphere at the handover. Taste call. */
const RELEASE_MARGIN = 3;

/**
 * The step the craft passes this, it is off the deck and its graze sphere is
 * clear of the hull: the bow is the ship's forward-most point, so anything this
 * far past it is more than `grazeRadius` from every proxy. Derived from the
 * live radius so raising it in tuning cannot make the first flight step scrape.
 */
export function releaseX(grazeRadius: number): number {
	return PROMETHEUS_DECK.bowX + grazeRadius + RELEASE_MARGIN;
}

/** Craft origin above the deck surface: the fighter sits on its gear. Taste call. */
const RIDE_HEIGHT = 3;

/** Nose along +X, wings level: a yaw of +90 degrees. */
const BOW: Quat = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };

export interface IntroState {
	readonly phase: IntroPhase;
	readonly phaseMs: number;
	/** Where the craft is. In 'flight' this is the pose handed to the flight model. */
	readonly craft: FlightState;
	/**
	 * The launch's release point (releaseX), fixed on the stroke's first step
	 * so a graze radius changed mid-throw in the dev panel cannot make the
	 * stroke jump (#89). Unset before the launch.
	 */
	readonly release?: number;
	/** Where the stroke began, fixed with `release` on its first step. Unset before. */
	readonly start?: FlightState;
}

function parked(tuning: IntroTuning): FlightState {
	return {
		position: {
			x: catapultX(tuning),
			y: PROMETHEUS_DECK.top + RIDE_HEIGHT,
			z: PROMETHEUS_DECK.z
		},
		orientation: BOW,
		speed: 0
	};
}

/** `'deck'` skips the title: instant replay restarts from the deck. */
export function createIntro(
	from: 'title' | 'deck' = 'title',
	tuning: IntroTuning = defaultIntroTuning
): IntroState {
	return { phase: from, phaseMs: 0, craft: parked(tuning) };
}

const EPSILON_MS = 1e-6;

export function stepIntro(
	state: IntroState,
	dtMs: number,
	launchPressed: boolean,
	tuning: IntroTuning,
	grazeRadius: number = defaultGrazeTuning.radius
): IntroState {
	const phaseMs = state.phaseMs + dtMs;
	switch (state.phase) {
		case 'title':
			return launchPressed ? { ...state, phase: 'deck', phaseMs: 0 } : { ...state, phaseMs };
		case 'deck':
			return phaseMs < tuning.deckSeconds * 1000 - EPSILON_MS
				? { ...state, phaseMs }
				: { ...state, phase: 'launch', phaseMs: 0 };
		case 'launch': {
			// Constant acceleration over the stroke, reaching launchSpeed at release.
			// The craft still stands where it parked on the stroke's first step.
			const release = state.release ?? releaseX(grazeRadius);
			const start = state.start ?? state.craft;
			const stroke = release - start.position.x;
			const accel = (tuning.launchSpeed * tuning.launchSpeed) / (2 * stroke);
			const t = phaseMs / 1000;
			const craft: FlightState = {
				...start,
				position: { ...start.position, x: start.position.x + 0.5 * accel * t * t },
				speed: accel * t
			};
			const clear = craft.position.x >= release;
			return {
				phase: clear ? 'flight' : 'launch',
				phaseMs: clear ? 0 : phaseMs,
				craft,
				release,
				start
			};
		}
		case 'flight':
			return { ...state, phaseMs };
	}
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/*
 * Beat 2's camera move: an orbit around the parked craft, from low ahead of it
 * on the outboard side (+Z, away from the hull), looking back at it with the
 * SDF-1 towering behind, round to the chase camera's own seat behind it. It
 * ends exactly where chaseCamera puts the eye, so the throw needs no cut.
 * Azimuth is measured from the nose toward +Z. Taste call: every number.
 */
const OPENING = { azimuth: (25 * Math.PI) / 180, radius: 45, height: 1.5, lift: 14 };
const UP: Vec3 = { x: 0, y: 1, z: 0 };

/** The scripted camera for the title and deck beats; null once the chase camera has it. */
export function introCamera(
	state: IntroState,
	tuning: IntroTuning = defaultIntroTuning
): ChaseView | null {
	if (state.phase !== 'title' && state.phase !== 'deck') return null;
	const t =
		state.phase === 'title' ? 0 : smooth(Math.min(1, state.phaseMs / (tuning.deckSeconds * 1000)));
	const a = lerp(OPENING.azimuth, SEAT.azimuth, t);
	const r = lerp(OPENING.radius, SEAT.radius, t);
	const h = lerp(OPENING.height, SEAT.height, t);
	const lift = lerp(OPENING.lift, SEAT.lift, t);
	const p = state.craft.position;
	return {
		eye: { x: p.x + r * Math.cos(a), y: p.y + h, z: p.z + r * Math.sin(a) },
		// Aim above the craft at first, to take in the ship, settling onto it.
		target: { x: p.x, y: p.y + lift, z: p.z },
		up: UP,
		boomOrientation: state.craft.orientation
	};
}
