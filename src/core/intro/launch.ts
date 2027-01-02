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
import { CHASE_BOOM, type ChaseView } from '../camera/chase';
import type { FlightState } from '../flight/model';
import { EPSILON_MS, smoothstep, type Quat, type Vec3 } from '../math';
import { shipLength } from '../sdf1';
import { TAKEOFF } from '../spare/takeoff';
import { pickBiome } from '../city/pick';

export type IntroPhase = 'title' | 'deck' | 'launch' | 'flight';

/**
 * Beats 1-3 open every run (#65, verdict A; Decisions/0010). `?intro=0` (or
 * `off`/`false`) skips straight to free flight: the fast reload for debugging
 * flight, which constitution §7 keeps cheap. `?biome=city` (#216) has no
 * intro either: the fighter starts inside Macross City.
 */
export function introEnabled(search: string): boolean {
	if (pickBiome(search) !== 'space') return false;
	const raw = new URLSearchParams(search).get('intro')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return raw !== '0' && raw !== 'off' && raw !== 'false';
}

export interface IntroTuning {
	/** Beat 2's camera move. Brief: establish scale, then go. */
	deckSeconds: number;
	/**
	 * Speed at the bow, m/s. The flight model's 50% throttle cruise is 120, its
	 * full throttle 200; what is over the player's throttle eases away
	 * (`handoverThrottle`).
	 */
	launchSpeed: number;
	/** Seconds free flight takes to come from launchSpeed to the player's own throttle (#2457). */
	handoverSeconds: number;
	/**
	 * Metres of deck between the parked craft and the bow: the takeoff run.
	 * David on #93: it started "right next to the edge". Clamped to the deck by
	 * catapultX.
	 */
	takeoffRun: number;
	/**
	 * The stroke's speed curve: speed goes as (t / T)^stroke, reaching
	 * launchSpeed at release. 1 is a constant pull; lower front-loads it, a
	 * hard kick easing off, and shortens the stroke to (1 + stroke) / 2 of the
	 * constant pull's time over the same deck to the same speed (#168).
	 */
	stroke: number;
}

/**
 * Taste call: every value is a guess, cheap to change. David on #2440 asked
 * for the start further back, so the deck's dressing lies ahead of it: the run
 * went from 350 m to 800 (#2457). He also wanted the launch fast (#168), and at
 * the old 120 m/s that run takes 9 s, so it now throws to full throttle's 200
 * and a little harder off the mark: about 5.5 s (it was 4.2), past 100 m/s in
 * the first second.
 */
export const defaultIntroTuning: IntroTuning = {
	deckSeconds: 4,
	launchSpeed: 200,
	handoverSeconds: 4,
	takeoffRun: 800,
	stroke: 0.35
};

/** The stroke curves `?stroke=` accepts: above 0 or it never moves, at most 3 or it barely does. */
const STROKE_RANGE = [0, 3] as const;

/**
 * `?run=<metres>` sets the takeoff run, to try other starts on a phone (#93);
 * `?stroke=<curve>` the stroke's curve (#168), `?stroke=1` the old constant pull.
 */
export function pickIntroTuning(search: string): IntroTuning {
	const params = new URLSearchParams(search);
	// Blank or missing reads as unset: Number('') is 0, which would clamp to MIN_RUN.
	const read = (key: string) => {
		const raw = params.get(key)?.trim();
		return raw ? Number(raw) : NaN;
	};
	const tuning = { ...defaultIntroTuning };
	const run = read('run');
	if (Number.isFinite(run)) tuning.takeoffRun = run;
	const stroke = read('stroke');
	if (stroke > STROKE_RANGE[0] && stroke <= STROKE_RANGE[1]) tuning.stroke = stroke;
	return tuning;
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
	z: shipLength(170),
	/**
	 * Where the level deck ends at the bow, as the player sees it (#2339). The
	 * sealed SDF-1 (#281) is drawn, not carrier 1011: its deck's level top
	 * plane (y -118, `pose.deck` in public/assets/sealed/sealed.json, 341.4 m
	 * long) runs from x -422 to x -90 across its width (only two 5 m side
	 * strips, z 136..141 and 198..203, reach on to -80.5), and ahead of that the
	 * bow falls away below the deck height (to y -167) out to `bowX`. Measured
	 * from the committed model by tools/assets/sealedDeck.test.ts, which fails if
	 * a re-bake moves it.
	 */
	deckEndX: shipLength(-90),
	/**
	 * The level deck's side edges at their narrowest, its forward end (the
	 * sealed model's top plane spans z 121.5..220.1 there, wider behind), so a
	 * marker between them is on the deck at every x it is laid (#2339).
	 */
	portZ: shipLength(121.5),
	starboardZ: shipLength(220.1)
} as const;

/** The shortest run catapultX allows. */
const MIN_RUN = 50;
/**
 * The chase seat (CHASE_BOOM), where the deck move ends and the throw is
 * watched from, as an orbit around the craft. The island clearance depends on it.
 */
export const SEAT = {
	azimuth: Math.PI,
	radius: CHASE_BOOM.back,
	height: CHASE_BOOM.up,
	lift: 0
} as const;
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

/** Craft origin above the deck surface: the fighter sits on its gear, its tyres on the deck (#2500). */
const RIDE_HEIGHT = TAKEOFF.rideHeight;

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

export function stepIntro(
	state: IntroState,
	dtMs: number,
	launchPressed: boolean,
	tuning: IntroTuning,
	grazeRadius: number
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
			// Speed goes as (t / T)^p, reaching launchSpeed at release after T
			// seconds; distance, its integral, as (t / T)^(p + 1). p = 1 is a
			// constant pull. The craft still stands where it parked on the
			// stroke's first step.
			const release = state.release ?? releaseX(grazeRadius);
			const start = state.start ?? state.craft;
			const stroke = release - start.position.x;
			const p = tuning.stroke;
			const T = ((1 + p) * stroke) / tuning.launchSpeed;
			const u = phaseMs / 1000 / T;
			const craft: FlightState = {
				...start,
				position: { ...start.position, x: start.position.x + stroke * u ** (1 + p) },
				speed: tuning.launchSpeed * u ** p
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

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Whether the launch intro is over for live play (#4584): none (`?intro=0` or a
 * city start), or the craft clear of the bow. A run that launched from the
 * title keeps its intro in `'flight'` to the end (`stepIntro` only keeps time
 * there), so `!run.intro` is never true in it; as `arrivalOver` in
 * core/arrival/arrival (#1478, #3088).
 */
export function launchOver(intro: IntroState | null): boolean {
	return !intro || intro.phase === 'flight';
}

/** Whether the catapult's speed is still easing into the player's throttle (`handoverThrottle`). */
export function handingOver(state: IntroState | null, tuning: IntroTuning | null): boolean {
	return (
		!!state && !!tuning && state.phase === 'flight' && state.phaseMs < tuning.handoverSeconds * 1000
	);
}

/**
 * The throttle the flight model gets just off the bow (#2457): the one that
 * holds launchSpeed at first, easing to the player's own over handoverSeconds.
 * The model answers a throttle in a fifth of a second, so without this a launch
 * faster than the cruise would brake hard the moment the rails let go.
 */
export function handoverThrottle(
	state: IntroState,
	throttle: number,
	tuning: IntroTuning,
	flight: { readonly minSpeed: number; readonly maxSpeed: number }
): number {
	const span = flight.maxSpeed - flight.minSpeed;
	const held = Math.min(1, Math.max(0, (tuning.launchSpeed - flight.minSpeed) / span));
	return lerp(held, throttle, smoothstep(0, 1, state.phaseMs / (tuning.handoverSeconds * 1000)));
}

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
		state.phase === 'title' ? 0 : smoothstep(0, 1, state.phaseMs / (tuning.deckSeconds * 1000));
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

/** The one-shot flag "Reload to apply" leaves for the next boot (#290). */
export const SKIP_INTRO_KEY = 'robotech.skipIntro';

type FlagStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** `sessionStorage`, or null where touching it throws (storage blocked). */
export function sessionStore(): FlagStore | null {
	try {
		return globalThis.sessionStorage ?? null;
	} catch {
		return null;
	}
}

/**
 * Ask the next boot to skip the title once, like `?intro=0`: the menu's
 * "Reload to apply" lands the player back in flight. Never throws: blocked
 * storage just means the title shows again.
 */
export function markSkipIntroOnce(store: FlagStore | null | undefined): void {
	try {
		store?.setItem(SKIP_INTRO_KEY, '1');
	} catch {
		// Nothing to do: the title shows.
	}
}

/** Whether the flag is set, leaving it be (the first-paint script's own check is the same). */
export function skipIntroOnce(store: FlagStore | null | undefined): boolean {
	try {
		return store?.getItem(SKIP_INTRO_KEY) === '1';
	} catch {
		return false;
	}
}

/** Read the flag and clear it, so a later plain reload shows the title again. */
export function consumeSkipIntroOnce(store: FlagStore | null | undefined): boolean {
	const skip = skipIntroOnce(store);
	try {
		store?.removeItem(SKIP_INTRO_KEY);
	} catch {
		// Nothing to do.
	}
	return skip;
}

/** The link as the boot reads it: with the flag consumed, `?intro=0` unless the link already says. */
export function withSkipIntro(search: string, skip: boolean): string {
	if (!skip) return search;
	const params = new URLSearchParams(search);
	if (params.has('intro')) return search;
	params.set('intro', '0');
	return `?${params.toString()}`;
}
