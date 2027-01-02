/**
 * The "Click to look" prompt (#4585): shown on foot (incl. in a car, on the
 * Cyclone and in armour) while mouse look is on and the pointer is unlocked
 * (e.g. Chromium refused to re-lock during its post-Esc cooldown, the menu was
 * closed with a gamepad, or Esc freed the mouse in a shared world). Never takes
 * a pointer event so clicking directly on the words still locks the canvas.
 * A status region hears it once as it appears.
 */
export const LOOK_PROMPT_TEXT = 'Click to look';

export function createLookPrompt(doc: Pick<Document, 'createElement'>, parent: HTMLElement) {
	const panel = doc.createElement('div');
	panel.id = 'look-prompt';
	panel.hidden = true;
	panel.setAttribute('aria-hidden', 'true');
	panel.textContent = LOOK_PROMPT_TEXT;
	// Never hidden: a live region must exist before it speaks.
	const said = doc.createElement('span');
	said.className = 'mission-said';
	said.setAttribute('role', 'status');
	parent.append(panel, said);
	let up = false;
	return {
		/** Each frame: true while the player needs to click to lock mouse look. */
		update(shown: boolean) {
			if (shown === up) return;
			up = shown;
			panel.hidden = !shown;
			said.textContent = shown ? LOOK_PROMPT_TEXT : '';
		}
	};
}
