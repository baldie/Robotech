/**
 * Tilt's centre, and how a turned screen gets a new one (#82, #325).
 *
 * Tilt steers by how far the screen is from the attitude it was centred on.
 * Turning the phone between portrait and landscape swaps the sensor's axes
 * under the screen, so the old centre means nothing: it must be dropped and a
 * new one taken in the new orientation's axes. On a real phone three things
 * made that go wrong (#325):
 *
 * - The browser's turn events differ (`orientationchange`, the
 *   `screen.orientation` change, neither, or the angle updating after the
 *   event), so a centre could be kept or taken against the wrong angle.
 * - The OS commits the rotation while the hand is still turning, and the
 *   grip takes a moment more to come to rest. A centre taken a fixed 300 ms
 *   after the event was often a reading from the middle of the turn, which
 *   then read as a hard tilt to one side for the rest of the flight.
 * - A centre was taken against whatever angle was current at that moment,
 *   while the reading beside it could belong to the other orientation.
 *
 * So: every reading carries the screen angle it was read under. Any change of
 * angle, whichever event announced it or none, starts a settle. While it
 * settles tilt holds level. The new centre is taken only once the angle has
 * stayed put for a moment and the readings have come to rest, in the new
 * angle's axes; if the hand never rests, after `maxMs` the latest reading is
 * taken anyway, so tilt is never stuck level.
 *
 * Engine-free: the device layer feeds it readings, angles and the clock.
 */
import {
	screenAttitude,
	tiltStick,
	type Attitude,
	type ScreenAttitude,
	type TouchTuning
} from './touch';

export interface TiltCentreTuning {
	/** After the last turn or change of angle, at least this long before a new centre, ms. */
	minMs: number;
	/** The readings must stay within `stillDeg` of each other this long, ms. */
	stillMs: number;
	/** How far, in degrees of the screen's pitch or bank, still readings may wander. */
	stillDeg: number;
	/** At most this long after the turn, a centre is taken whether the hand rests or not, ms. */
	maxMs: number;
}

/** A short level hold is fine (#325, Scout's call): about half a second after the turn. */
export const defaultTiltCentreTuning: TiltCentreTuning = {
	minMs: 300,
	stillMs: 250,
	stillDeg: 4,
	maxMs: 1500
};

const deg = Math.PI / 180;
const LEVEL = { pitch: 0, yaw: 0 };

function apart(a: ScreenAttitude, b: ScreenAttitude) {
	const wrap = (x: number) => Math.abs(Math.atan2(Math.sin(x), Math.cos(x)));
	return Math.max(wrap(a.pitch - b.pitch), wrap(a.bank - b.bank));
}

/** Two readings of the screen angle are one orientation: -90 and 270 are the same turn. */
function sameAngle(a: number, b: number) {
	return (((a - b) % 360) + 360) % 360 === 0;
}

export function createTiltCentre(tuning: TiltCentreTuning = defaultTiltCentreTuning) {
	/** The centre, and the angle it was taken under. */
	let centre: { attitude: ScreenAttitude; angle: number } | null = null;
	/** The latest reading, and the angle it was read under. */
	let latest: { attitude: Attitude; angle: number } | null = null;
	/** The angle last seen, from a reading or the device layer's own look. */
	let seen: number | null = null;
	/** A settle in progress: since when, and where the current still stretch began. */
	let settle: { since: number; anchor: ScreenAttitude | null; stillSince: number } | null = null;

	function turned(nowMs: number) {
		centre = null;
		settle = { since: nowMs, anchor: null, stillSince: nowMs };
	}

	/** The screen angle as it is now: a change is a turn, announced or not. */
	function observe(angle: number, nowMs: number) {
		if (seen !== null && !sameAngle(angle, seen)) turned(nowMs);
		seen = angle;
	}

	return {
		/**
		 * A turn event (`orientationchange`, the `screen.orientation` change):
		 * drop the centre and hold level until the grip settles. The angle may
		 * not have changed yet; when it does, the settle starts over.
		 */
		turned,
		observe,
		/** A sensor reading, under the screen angle current as it arrived. */
		reading(attitude: Attitude, angle: number, nowMs: number) {
			observe(angle, nowMs);
			latest = { attitude, angle };
			const screen = screenAttitude(attitude, angle);
			if (!settle) {
				// The very first reading is the centre until something better comes.
				centre ??= { attitude: screen, angle };
				return;
			}
			if (!settle.anchor || apart(screen, settle.anchor) > tuning.stillDeg * deg) {
				settle.anchor = screen;
				settle.stillSince = nowMs;
			}
			const waited = nowMs - settle.since;
			const still = nowMs - settle.stillSince >= tuning.stillMs;
			if ((waited >= tuning.minMs && still) || waited >= tuning.maxMs) {
				centre = { attitude: screen, angle };
				settle = null;
			}
		},
		/**
		 * Centre on how the device is held now: control is handed over, or the
		 * player recalibrates. Mid-turn the settle decides instead, so a hand
		 * still turning is never the centre.
		 */
		recentre() {
			if (settle) return;
			centre = latest && {
				attitude: screenAttitude(latest.attitude, latest.angle),
				angle: latest.angle
			};
		},
		/** Forget everything: a fresh sensor, a fresh tilt (#182). */
		forget() {
			centre = null;
			latest = null;
			seen = null;
			settle = null;
		},
		/**
		 * The stick tilt gives under the screen angle now. Level while there is
		 * no centre, while a turn settles, and whenever the reading, the centre
		 * and the screen do not all share one angle.
		 */
		stick(angle: number, nowMs: number, touch: TouchTuning): { pitch: number; yaw: number } {
			observe(angle, nowMs);
			if (settle || !centre || !latest) return LEVEL;
			if (!sameAngle(latest.angle, angle) || !sameAngle(centre.angle, angle)) return LEVEL;
			return tiltStick(screenAttitude(latest.attitude, angle), centre.attitude, touch);
		},
		/** A reading has arrived since the last forget(). */
		get hasReading() {
			return latest !== null;
		},
		/** A turn is settling: tilt holds level. */
		get settling() {
			return settle !== null;
		}
	};
}

export type TiltCentre = ReturnType<typeof createTiltCentre>;
