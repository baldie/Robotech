/**
 * The words high over the road while the Cyclone's tank is empty under its
 * rider (#4095). Core says when and what (core/earth/cells `emptyWords`); this
 * shows it, up for as long as it is so. Never takes a touch. A status region
 * hears it once, as it comes up.
 */
export function createTankWords(doc: Pick<Document, 'createElement'>, parent: HTMLElement) {
	const panel = doc.createElement('div');
	panel.id = 'tank-words';
	panel.hidden = true;
	panel.setAttribute('aria-hidden', 'true');
	// Never hidden: a live region must exist before it speaks.
	const said = doc.createElement('span');
	said.className = 'mission-said';
	said.setAttribute('role', 'status');
	parent.append(panel, said);
	let up: string | null = null;
	return {
		/** Each frame: the words, or null. */
		update(words: string | null) {
			if (words === up) return;
			up = words;
			panel.hidden = !words;
			if (words) panel.textContent = words;
			said.textContent = words ?? '';
		}
	};
}
