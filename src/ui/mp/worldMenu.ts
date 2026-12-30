/**
 * The settings menu in a shared world (#3029): the world goes on behind it, so
 * it does not say "Paused". And the room's idle warning (spec section 6.3),
 * whose clock an open menu does not stop: in the menu while it is open, over
 * the game while it is not (#3216). Part of the shared world's chunk.
 */
import './mp.css';
import type { MpClient } from '../../core/net/mp/client';

export const WORLD_MENU_TITLE = 'Menu';

/** How often the warning is looked for, ms. */
const LOOK_MS = 250;

/** What the page says of idling or a refused return, its menu open or not: '' while there is nothing to say. */
export function idleLine(
	{
		idleWarning,
		kicked,
		refused
	}: Pick<MpClient, 'idleWarning' | 'kicked'> & Partial<Pick<MpClient, 'refused'>>,
	menuOpen: boolean
) {
	if (refused === 'full')
		return `Your place was given up and this world is full now. ${menuOpen ? 'Use Leave world to pick another, or close the menu to try again' : 'Open the menu to leave, or move again when a place opens'}`;
	if (refused === 'version') return 'A new version is out. Reload to come back in';
	if (refused || kicked === 'closed')
		return `This world is no longer open. ${menuOpen ? 'Use Leave world to pick another' : 'Open the menu to leave'}`;
	if (kicked === 'idle')
		return `You were away too long, so your place was given up. ${menuOpen ? 'Close the menu' : 'Move'} to come back in`;
	if (idleWarning === null) return '';
	return `Still there? Your place is given up within ${idleWarning} seconds. ${menuOpen ? 'Close the menu and move' : 'Move'} to keep it`;
}

/** The page's menu is a shared world's from now on. */
export function worldMenu(mp: MpClient): void {
	const title = document.querySelector('#settings-title');
	if (title) title.textContent = WORLD_MENU_TITLE;
	const menu = document.querySelector<HTMLDialogElement>('#settings');
	const inMenu = document.querySelector('#idle-line');
	const onScreen = document.createElement('p');
	onScreen.className = 'mp-idle';
	onScreen.setAttribute('role', 'status');
	document.body.append(onScreen);
	const say = (line: Element | null, said: string) => {
		if (line && line.textContent !== said) line.textContent = said;
	};
	setInterval(() => {
		const open = !!menu?.open;
		say(inMenu, idleLine(mp, true));
		say(onScreen, open ? '' : idleLine(mp, false));
	}, LOOK_MS);
}
