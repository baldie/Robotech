/**
 * The on-screen mode buttons' wiring: Transform (#218, #315) and, on touch,
 * Battloid (#324).
 *
 * Neither button may take focus: the game clears its input when focus leaves
 * the canvas, which wiped the press (a click did nothing, a phone tap never
 * reached Guardian), so pointerdown and mousedown are cancelled. A click with
 * no pointer behind it (detail 0: Enter or Space on the focused button) is a
 * tap.
 *
 * On a phone a finger is a plain tap, never a hold (#324): a long press is the
 * browser's (its menu, callout, text selection, magnifier), and iOS Safari
 * only gives it up when the touchstart itself is cancelled; cancelling the
 * pointer events and `contextmenu`, as #320 did, is not enough there. So the
 * touchstart is cancelled too, which also drops the click a tap would
 * synthesise: a touch acts on its pointerdown and hands focus back on its
 * pointerup. Battloid has its own button on touch, so Transform needs no hold.
 */
export interface TransformPresses {
	pressTransform(): void;
	pressTransformDown(): void;
	pressTransformUp(): void;
}

export interface BattloidPresses {
	pressBattloid(): void;
}

/** Nothing the browser does with a finger or a mouse button on a game button. */
function guard(button: HTMLElement) {
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('touchstart', cancel, { passive: false });
	button.addEventListener('mousedown', cancel);
	button.addEventListener('contextmenu', cancel);
	button.addEventListener('selectstart', cancel);
	button.addEventListener('dragstart', cancel);
}

const isTouch = (event: Event) => (event as PointerEvent).pointerType === 'touch';

export function bindTransformButton(
	button: HTMLElement,
	input: TransformPresses,
	/** Back to the canvas after a click, so the flight keys keep working. */
	refocus: () => void
) {
	guard(button);
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		// A finger taps at once: Fighter and Guardian, and Battloid back to Guardian.
		if (isTouch(event)) input.pressTransform();
		else input.pressTransformDown();
	});
	for (const type of ['pointerup', 'pointercancel', 'pointerleave'])
		button.addEventListener(type, (event) => {
			if (isTouch(event)) {
				if (type === 'pointerup') refocus();
			} else input.pressTransformUp();
		});
	button.addEventListener('click', (event) => {
		if ((event as MouseEvent).detail === 0) input.pressTransform();
		refocus();
	});
}

/** The Battloid button (#324): a tap stands Guardian up or crouches Battloid back. */
export function bindBattloidButton(
	button: HTMLElement,
	input: BattloidPresses,
	refocus: () => void
) {
	guard(button);
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		input.pressBattloid();
	});
	button.addEventListener('pointerup', refocus);
	button.addEventListener('click', (event) => {
		if ((event as MouseEvent).detail === 0) input.pressBattloid();
		refocus();
	});
}
