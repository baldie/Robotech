/**
 * The Crouch button (#416, #971 S5), touch only, on foot: held down,
 * the pilot ducks, as C and the pad's LB do; let go, they stand. It sits over
 * the Jump button in the thumb column, which on foot is the pilot's jump. In
 * Battloid (#1108) it kneels the machine, over its Jump the same way.
 * Like the column's other buttons (#324) it never takes focus and brings up
 * no callout; it keeps its pointer, and lets go when hidden.
 */
export interface CrouchPresses {
	pressCrouch(down: boolean): void;
}

export function bindCrouchButton(button: HTMLElement | null, input: CrouchPresses) {
	if (!button) return { show() {} };
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('touchstart', cancel, { passive: false });
	button.addEventListener('mousedown', cancel);
	button.addEventListener('contextmenu', cancel);
	button.addEventListener('selectstart', cancel);
	button.addEventListener('dragstart', cancel);
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		button.setPointerCapture?.((event as PointerEvent).pointerId);
		input.pressCrouch(true);
	});
	const up = () => input.pressCrouch(false);
	button.addEventListener('pointerup', up);
	button.addEventListener('pointercancel', up);
	button.addEventListener('lostpointercapture', up);
	let shown = false;
	return {
		/** Shows it on touch, on foot or in Battloid; hiding it lets go of the crouch. */
		show(on: boolean) {
			if (on === shown) return;
			shown = on;
			button.hidden = !on;
			if (!on) input.pressCrouch(false);
		}
	};
}
