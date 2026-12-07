import type { ControlPrefs, SavedPrefs } from '../../core/input/prefs';
import type { TouchScheme } from '../../core/input/touch';

/** The parts of flight input a settings change reaches (render/devices/flightInput). */
export interface PrefsTarget {
	setInvert(prefs: { invertPitch: boolean; invertWheel: boolean }): void;
	/** True when the scheme changed. */
	setScheme(scheme: TouchScheme): boolean;
	/** Asks iOS for motion inside the gesture; settles once it has answered. */
	calibrate(): Promise<void>;
}

/**
 * The settings menu's onPrefs (#128, #182): fly with what changed and store it.
 * Runs inside the switch's click, so turning tilt on may ask iOS for motion;
 * an invert toggle never does. Settles once any answer is in, for the menu to
 * show "Motion is off" at once.
 */
export function applyPrefs(input: PrefsTarget, save: (saved: SavedPrefs) => void) {
	return (effective: ControlPrefs, saved: SavedPrefs): Promise<void> => {
		input.setInvert(effective);
		save(saved);
		const changed = input.setScheme(effective.tilt ? 'tilt' : 'drag');
		return changed && effective.tilt ? input.calibrate() : Promise.resolve();
	};
}
