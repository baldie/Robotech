/**
 * The car's prompt (#810, standard since #1385), on the Use
 * (#1383, David: "instead of "E" to drive, use the use button, and instead of
 * "Drive" it should say "Get in" "Get out". no button needed for "slow
 * down""). On foot beside a parked car it says "Get in" (a dented one too: it
 * takes the pilot but will not start), and in a car "Get out". Off touch it
 * carries the Use's glyph, "Get in (F)" (ui/hud/usePrompt `labelThumbButtons`);
 * on touch it is the Use's button, its press and hold the Use's own
 * (ui/hud/exitButton `bindExitPresses`).
 *
 * While the car still rolls too fast to get out of (#1344, core/drive
 * `GET_OUT_SPEED`) there is no button and no words at all (#1473, David: no
 * "Slow down" label): core still offers `'slow'`, the HUD draws nothing for it.
 * It sits in the thumb column over Crouch, the on-foot buttons' top. Like the
 * column's other buttons it never takes focus and brings up no callout.
 */
import { bindExitPresses, type ExitPresses } from './exitButton';

export type DriveOffer = 'in' | 'dead' | 'out' | 'slow' | null;

/** The button's words for an offer: never "Drive" (#1383). */
export function driveLabel(offer: Exclude<DriveOffer, null | 'slow'>): string {
	return offer === 'out' ? 'Get out' : 'Get in';
}

export function bindDriveButton(button: HTMLElement | null, input: ExitPresses) {
	if (!button) return { show() {} };
	const presses = bindExitPresses(button, input);
	let shown: DriveOffer = null;
	return {
		/** Shows what the Use does for the car now, or hides it with nothing to do. */
		show(offer: DriveOffer) {
			if (offer === shown) return;
			shown = offer;
			// Too fast to get out (#1473): nothing to say, nothing to press.
			const label = offer && offer !== 'slow' ? driveLabel(offer) : null;
			button.hidden = !label;
			if (label) button.textContent = label;
			else presses.release();
		}
	};
}
