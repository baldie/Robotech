/**
 * The on-screen Fire button's wiring (#220): hold it and the gun pod fires,
 * for as long as the finger or mouse stays down on it. Like the Transform
 * button (#315), it must never take focus: the game clears its input when
 * focus leaves the canvas, which would let go of the trigger, so pointerdown
 * and mousedown are cancelled, and a long press brings up no callout.
 */
export interface FirePresses {
	pressFire(down: boolean): void;
}

export function bindFireButton(button: HTMLElement, input: FirePresses) {
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		// Keep the press's release coming here, wherever the pointer goes.
		button.setPointerCapture?.(event.pointerId);
		input.pressFire(true);
	});
	button.addEventListener('mousedown', cancel);
	button.addEventListener('contextmenu', cancel);
	// iOS keeps its callout, selection and magnifier unless the touchstart is cancelled (#324).
	button.addEventListener('touchstart', cancel, { passive: false });
	button.addEventListener('selectstart', cancel);
	button.addEventListener('dragstart', cancel);
	for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture'])
		button.addEventListener(type, () => input.pressFire(false));
	return {
		/**
		 * Shows or hides it. Hidden mid-press (the gun stops being ready, #220
		 * review), it lets go: a hidden button sends no pointerup.
		 */
		show(on: boolean) {
			if (button.hidden === !on) return;
			button.hidden = !on;
			if (!on) input.pressFire(false);
		}
	};
}
