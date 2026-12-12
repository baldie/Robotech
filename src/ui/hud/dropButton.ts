/**
 * The on-screen Drop button (#918): on foot, while the pilot holds something
 * (the repair kit or Minmei's tape), a tap puts it down at their feet, as V
 * and the pad's Y do. It sits one slot above the Get out button, at the foot
 * of the thumb column (`--thumb-slot` 1), whether that one shows or not, so
 * the thumb always finds it in the same place. Like the column's other
 * buttons it never takes focus and brings up no callout.
 */
export interface DropPresses {
	pressDrop(): void;
}

export function bindDropButton(button: HTMLElement | null, input: DropPresses) {
	if (!button) return { show() {} };
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		input.pressDrop();
	});
	button.addEventListener('mousedown', cancel);
	button.addEventListener('contextmenu', cancel);
	button.addEventListener('touchstart', cancel, { passive: false });
	button.addEventListener('selectstart', cancel);
	button.addEventListener('dragstart', cancel);
	let shown = false;
	return {
		/** Shows it while the pilot holds something on foot; hides it otherwise. */
		show(on: boolean) {
			if (on === shown) return;
			shown = on;
			button.hidden = !on;
		}
	};
}
