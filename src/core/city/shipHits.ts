/**
 * Ship hits outside (#743, Lark's idea, David's A): every two to four
 * minutes in Macross City, a hit on the SDF-1's hull reaches the city inside
 * it. A deep boom through the hull (ui/shipHitAudio), one soft shiver of the
 * view, and a cluster of the hold's ceiling bay lights (#670) blinking off and
 * on in a ripple out from where it hit (render/city/shader.ts `SHIP_DIP`).
 *
 * Standard since David kept it (#919, 2026-12-11); `?shiphits=off` is the kill
 * switch. Engine-free: main.ts steps it on the city's own clock; a shared world's
 * hits are its own, by its seed and its clock (#3034, `worldHits`).
 *
 * Never in the first 30 s after arriving, never while a building is rumbling
 * or coming down (#581, whose rumble is a tell David chose), never while the
 * MIA screen is up (#637): main.ts disarms it or holds it (`blocked`), and a
 * held hit waits `afterBlockS` past the hold before it comes.
 *
 * Taste: every number here is a guess (pacing, colour-lighting), the feature
 * kept by David (Taste.md). If it nags, it should be rarer rather than gone.
 */
import { seeded } from '../breach/random';
import { arrivalOver, type Arrival } from '../arrival/arrival';
import { CITY } from './layout';

export const SHIP_HITS = {
	/** Seconds after arriving in the city with none. */
	holdOffS: 30,
	/** Seconds of the city to the first: a window inside the next ones', so one is met early. */
	firstS: [60, 120] as const,
	/** Seconds between hits after that. */
	gapS: [120, 240] as const,
	/** Seconds a held hit waits past whatever held it (a building's rumble and fall). */
	afterBlockS: 4,
	/**
	 * Seconds after a building starts to rumble, or falls (#581), that hold
	 * a hit: past its 3.5 s sink and most of its collapse sound.
	 */
	collapseQuietS: 8,
	/** Metres in from the hold's walls that a hit's ripple can start over. */
	inset: 250,
	/**
	 * The view's shiver: radians of aim at its peak (about a third of a degree;
	 * a hit on the pilot with the shield down is about ten degrees), up over
	 * `riseS`, gone by `seconds`.
	 */
	shiver: { peak: 0.006, riseS: 0.06, seconds: 0.55 },
	/**
	 * The ceiling's lights: a ripple out from the hit at `speed` m/s, as far as
	 * `radius` m, through `share` of the bays it reaches; each goes out for
	 * `offS`, back on for `onS`, out for `againS`, then on for good.
	 */
	ripple: { speed: 420, radius: 560, share: 0.6, offS: 0.12, onS: 0.07, againS: 0.18 }
} as const;

/** A hit: where over the hold it lands, which bays it picks, and seconds since. */
export interface ShipHit {
	readonly x: number;
	readonly z: number;
	/** 0 < seed <= 1: which bays blink (the shader's hash of it); 0 is no hit. */
	readonly seed: number;
	readonly s: number;
}

export interface ShipHitState {
	/** Seconds armed: in the city, the arrival over, the run on. */
	readonly armedS: number;
	/** When (armedS) the next one is due. */
	readonly nextS: number;
	/** Seconds since anything last held it. */
	readonly quietS: number;
	/** The last hit while its effects run, else null. */
	readonly hit: ShipHit | null;
}

/** A page that asks later than this, s, has missed the hit: it stood still, or has just come in. */
const HIT_LATE_S = 0.5;

const within = (range: readonly [number, number], random: () => number) =>
	range[0] + (range[1] - range[0]) * random();

export function startShipHits(random: () => number): ShipHitState {
	return { armedS: 0, nextS: within(SHIP_HITS.firstS, random), quietS: Infinity, hit: null };
}

/** A hit as it lands: where over the hold, and which bays it picks. */
function landing(random: () => number): ShipHit {
	const { inset } = SHIP_HITS;
	return {
		x: CITY.x0 + inset + (CITY.x1 - CITY.x0 - 2 * inset) * random(),
		z: CITY.z0 + inset + (CITY.z1 - CITY.z0 - 2 * inset) * random(),
		// Never 0, which the shader reads as no hit.
		seed: 1 - random() * 0.999,
		s: 0
	};
}

/** `hit` `dtS` on, null once it is done with. */
function aged(hit: ShipHit | null, dtS: number): ShipHit | null {
	const now = hit && { ...hit, s: hit.s + dtS };
	return now && shipHitOver(now.s) ? null : now;
}

/** Whether a hit `s` seconds old is done with: its shiver and its ripple over. */
export function shipHitOver(s: number): boolean {
	const r = SHIP_HITS.ripple;
	const ripple = r.radius / r.speed + r.offS + r.onS + r.againS;
	return s > Math.max(SHIP_HITS.shiver.seconds, ripple);
}

/** What main.ts knows of the moment, for `shipHitsArmed`. */
export interface ShipHitMoment {
	/** In the city, its biome up. */
	readonly inCity: boolean;
	readonly arrival: Arrival | null;
	/** The run is over. */
	readonly ended: boolean;
	/** The MIA screen is up (#637). */
	readonly mia: boolean;
}

/**
 * Whether hits may count down: in the city, the arrival over, the run on and
 * the pilot alive. A run that flew in keeps its arrival to the end, so it asks
 * `arrivalOver`, never `!arrival` (#3089).
 */
export function shipHitsArmed({ inCity, arrival, ended, mia }: ShipHitMoment): boolean {
	return inCity && arrivalOver(arrival) && !ended && !mia;
}

/**
 * `dtS` seconds on (0 while paused). Disarmed (out of the city, arriving, the
 * run over or MIA) it starts over, the hold-off with it; `blocked` holds a hit
 * that is due. `fired` is the hit that lands this step, else null.
 */
export function stepShipHits(
	state: ShipHitState,
	dtS: number,
	{ armed, blocked }: { armed: boolean; blocked: boolean },
	random: () => number
): { state: ShipHitState; fired: ShipHit | null } {
	if (!armed) {
		const fresh = state.armedS === 0 && state.hit === null;
		return { state: fresh ? state : startShipHits(random), fired: null };
	}
	const armedS = state.armedS + dtS;
	const quietS = blocked ? 0 : state.quietS + dtS;
	const hit = aged(state.hit, dtS);
	if (blocked || armedS < state.nextS || quietS < SHIP_HITS.afterBlockS)
		return { state: { ...state, armedS, quietS, hit }, fired: null };
	const fired = landing(random);
	return {
		state: { armedS, nextS: armedS + within(SHIP_HITS.gapS, random), quietS, hit: fired },
		fired
	};
}

/**
 * A shared world's hits (#3034), from its seed and its clock: every page hears
 * the same ones at the same moment. Asked with the clock now, it says the hit
 * that has just landed, once.
 */
export function worldHits(seed: number): (clockMs: number) => ShipHit | null {
	const random = seeded((seed ^ 0x5d_f1_30_34) >>> 0);
	let atMs = within(SHIP_HITS.firstS, random) * 1000;
	return (clockMs) => {
		let heard: ShipHit | null = null;
		// Each in turn, so all of them are drawn alike by a page that came in late.
		while (clockMs >= atMs) {
			const s = (clockMs - atMs) / 1000;
			const hit = landing(random);
			heard = s <= HIT_LATE_S ? { ...hit, s } : null;
			atMs += within(SHIP_HITS.gapS, random) * 1000;
		}
		return heard;
	};
}

/** `stepShipHits` in a shared world (#3034): `due` is its own (`worldHits`). A page it is held from misses it. */
export function stepWorldHits(
	state: ShipHitState,
	dtS: number,
	{ armed, blocked }: { armed: boolean; blocked: boolean },
	due: ShipHit | null
): { state: ShipHitState; fired: ShipHit | null } {
	const fired = armed && !blocked ? due : null;
	return { state: { ...state, hit: fired ?? (armed ? aged(state.hit, dtS) : null) }, fired };
}

/** Radians of aim the view shivers by, `s` seconds after the hit. */
export function shiverAt(s: number): number {
	const { peak, riseS, seconds } = SHIP_HITS.shiver;
	if (!(s > 0) || s >= seconds) return 0;
	if (s < riseS) return (peak * s) / riseS;
	const k = (s - riseS) / (seconds - riseS);
	return peak * (1 - k) * (1 - k);
}

/**
 * Whether a ceiling light `dist` metres (on plan) from the hit is out, `s`
 * seconds after it, for a bay whose pick (0..1, the shader's hash) is `pick`:
 * the shader's SHIP_DIP, here to test.
 */
export function blinkOut(s: number, dist: number, pick: number): boolean {
	const r = SHIP_HITS.ripple;
	if (pick >= r.share || dist > r.radius) return false;
	const t = s - dist / r.speed;
	return (t >= 0 && t < r.offS) || (t >= r.offS + r.onS && t < r.offS + r.onS + r.againS);
}

/** Ship hits outside (#743): standard since David kept it (#919, 2026-12-11); `?shiphits=off` is the kill switch. */
export function pickShipHits(search: string): boolean {
	const raw = new URLSearchParams(search).get('shiphits')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
