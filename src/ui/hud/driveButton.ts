/**
 * The Drive button (#810, Options > Experimental > Drivable cars): on foot
 * beside a parked car it shows "Drive" (or, beside a dented one, "Get in": it
 * takes the pilot but will not start), and in a car "Get out", or "Slow down"
 * while it still rolls too fast to get out of (#1344, core/drive
 * `GET_OUT_SPEED`: the press does nothing then, so the button dims). A tap does what
 * E and the pad's Back do. Off touch it carries the key's glyph, "Drive (E)"
 * (ui/hud/usePrompt `labelThumbButtons`), so it is the keyboard's prompt too;
 * on touch it is the control. It sits in the thumb column over Crouch, the
 * on-foot buttons' top. Like the column's other buttons it never takes focus
 * and brings up no callout.
 */
export interface DrivePresses {
	pressDrive(): void;
}

export type DriveOffer = 'in' | 'dead' | 'out' | 'slow' | null;

/** The button's words for an offer. */
export function driveLabel(offer: Exclude<DriveOffer, null>): string {
	return offer === 'in'
		? 'Drive'
		: offer === 'dead'
			? 'Get in'
			: offer === 'slow'
				? 'Slow down'
				: 'Get out';
}

export function bindDriveButton(button: HTMLElement | null, input: DrivePresses) {
	if (!button) return { show() {} };
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		input.pressDrive();
	});
	button.addEventListener('mousedown', cancel);
	button.addEventListener('contextmenu', cancel);
	button.addEventListener('touchstart', cancel, { passive: false });
	button.addEventListener('selectstart', cancel);
	button.addEventListener('dragstart', cancel);
	let shown: DriveOffer = null;
	return {
		/** Shows what the press does now, or hides it with nothing to do. */
		show(offer: DriveOffer) {
			if (offer === shown) return;
			shown = offer;
			button.hidden = !offer;
			if (offer) button.textContent = driveLabel(offer);
			button.classList.toggle('waiting', offer === 'slow');
		}
	};
}
