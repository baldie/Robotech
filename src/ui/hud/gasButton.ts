/**
 * The phone's Accelerate button (#3294, David: "there should be a acceleration
 * button instead of pressing up"): held, what the pilot drives goes, as Shift
 * and the pad's A do; the left thumb steers and brakes. In the thumb column,
 * shown only at the wheel. Like the column's other buttons (#324) it never
 * takes focus and brings up no callout. It keeps its pointer, so a thumb that
 * drifts off it in a turn does not lift the foot, and lets go when hidden.
 */
export interface GasPresses {
	pressGas(down: boolean): void;
}

export function bindGasButton(button: HTMLElement | null, input: GasPresses) {
	if (!button) return { show() {} };
	let held = false;
	const press = (down: boolean) => {
		if (down === held) return;
		held = down;
		input.pressGas(down);
	};
	const cancel = (event: Event) => event.preventDefault();
	for (const type of ['mousedown', 'contextmenu', 'selectstart', 'dragstart'])
		button.addEventListener(type, cancel);
	button.addEventListener('touchstart', cancel, { passive: false });
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		button.setPointerCapture?.((event as PointerEvent).pointerId);
		press(true);
	});
	for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
		button.addEventListener(type, () => press(false));
	return {
		/** Shows it at the wheel, on touch; hiding it lets go. */
		show(on: boolean) {
			if (button.hidden === !on) return;
			button.hidden = !on;
			if (!on) press(false);
		}
	};
}
