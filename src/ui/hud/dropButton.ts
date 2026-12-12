/**
 * The Drop button (#918, #924): on foot, while the pilot holds something
 * (the repair kit or Minmei's tape), it shows on the right with the other
 * action buttons, and a tap puts the item down at their feet, as G and the
 * pad's Y do. Off touch it carries the key's glyph, "Drop (G)" (ui/hud/usePrompt
 * `labelThumbButtons`); on touch it is the control. Hidden with an empty hand
 * and in the Veritech. It sits at the foot of the thumb column (nothing else
 * of it shows on foot); under `?usekey=old` one slot above the Get out box,
 * whether that one shows or not, so the thumb always finds it in the same
 * place. Like the column's other buttons it never takes focus and brings up
 * no callout.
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
