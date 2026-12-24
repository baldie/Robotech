/**
 * The settings menu in a shared world (#3029): the world goes on behind it, so
 * it does not say "Paused", and it shows the room's idle warning, whose clock an
 * open menu does not stop (spec section 6.3). Part of the shared world's chunk.
 */
import type { MpClient } from '../../core/net/mp/client';

export const WORLD_MENU_TITLE = 'Menu';

/** How often the warning is looked for, ms. */
const LOOK_MS = 250;

/** What the menu says of idling: '' while there is nothing to say. */
export function idleLine({ idleWarning, kicked }: Pick<MpClient, 'idleWarning' | 'kicked'>) {
	if (kicked === 'idle')
		return 'You were away too long, so your place was given up. Close the menu to come back in';
	if (idleWarning === null) return '';
	return `Still there? Your place is given up within ${idleWarning} seconds. Close the menu and move to keep it`;
}

/** The page's menu is a shared world's from now on. */
export function worldMenu(mp: MpClient): void {
	const title = document.querySelector('#settings-title');
	if (title) title.textContent = WORLD_MENU_TITLE;
	const line = document.querySelector('#idle-line');
	if (!line) return;
	setInterval(() => {
		const said = idleLine(mp);
		if (line.textContent !== said) line.textContent = said;
	}, LOOK_MS);
}
