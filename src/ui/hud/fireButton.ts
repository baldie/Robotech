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
		input.pressFire(true);
	});
	button.addEventListener('mousedown', cancel);
	button.addEventListener('contextmenu', cancel);
	for (const type of ['pointerup', 'pointercancel', 'pointerleave'])
		button.addEventListener(type, () => input.pressFire(false));
}
