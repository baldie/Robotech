/**
 * The on-screen Transform button's wiring (#218, #315): tap or hold, like E.
 * The press goes down and up on the button itself. The button must never take
 * focus: the game clears its input when focus leaves the canvas, which wiped
 * the press (a click did nothing, a phone tap never reached Guardian), so
 * pointerdown and mousedown are cancelled. A click with no pointer behind it
 * (detail 0: Enter or Space on the focused button) is a tap.
 */
export interface TransformPresses {
	pressTransform(): void;
	pressTransformDown(): void;
	pressTransformUp(): void;
}

export function bindTransformButton(
	button: HTMLElement,
	input: TransformPresses,
	/** Back to the canvas after a click, so the flight keys keep working. */
	refocus: () => void
) {
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		input.pressTransformDown();
	});
	button.addEventListener('mousedown', cancel);
	// A long press on a phone is the hold: no callout menu.
	button.addEventListener('contextmenu', cancel);
	for (const type of ['pointerup', 'pointercancel', 'pointerleave'])
		button.addEventListener(type, () => input.pressTransformUp());
	button.addEventListener('click', (event) => {
		if ((event as MouseEvent).detail === 0) input.pressTransform();
		refocus();
	});
}
