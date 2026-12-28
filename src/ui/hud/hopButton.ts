/**
 * Battloid's Jump button (#705), touch only: a tap hops it on its thrusters,
 * as Space and the pad's X do. Shown in Battloid with the pilot in, in the
 * thumb column over Fire. Like the column's other buttons (#324) it never
 * takes focus (the game clears its input when focus leaves the canvas) and
 * brings up no callout: the press acts on its pointerdown.
 */
export interface HopPresses {
	pressHop(): void;
	holdHop?(down: boolean): void;
}

export function bindHopButton(button: HTMLElement, input: HopPresses, refocus: () => void) {
	let held = false;
	const hold = (down: boolean) => {
		if (down === held) return;
		held = down;
		input.holdHop?.(down);
	};
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('touchstart', cancel, { passive: false });
	button.addEventListener('mousedown', cancel);
	button.addEventListener('contextmenu', cancel);
	button.addEventListener('selectstart', cancel);
	button.addEventListener('dragstart', cancel);
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		button.setPointerCapture?.((event as PointerEvent).pointerId);
		input.pressHop();
		hold(true);
	});
	button.addEventListener('pointerup', () => {
		hold(false);
		refocus();
	});
	for (const type of ['pointercancel', 'lostpointercapture'])
		button.addEventListener(type, () => hold(false));
	// Enter or Space on the focused button (no pointer behind it): a tap.
	button.addEventListener('click', (event) => {
		if ((event as MouseEvent).detail === 0) input.pressHop();
		refocus();
	});
	return {
		show(on: boolean) {
			if (button.hidden === !on) return;
			button.hidden = !on;
			if (!on) hold(false);
		}
	};
}
