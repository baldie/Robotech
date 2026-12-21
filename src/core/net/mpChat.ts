/**
 * `view`: `?mpchat=on` turns on multiplayer chat (#2239, spec section 10,
 * phase 3). It stacks on `mpjoin` (#2213): with that off there is no world to
 * talk in, so it does nothing. Kept outside `core/net/mp/` so single player's
 * boot chunk never loads multiplayer code (#1559).
 */
import { pickMpJoin } from './mpJoin';

export function pickMpChat(search: string): boolean {
	return (
		pickMpJoin(search) && new URLSearchParams(search).get('mpchat')?.trim().toLowerCase() === 'on'
	);
}

/**
 * `?mpchatdemo=1` (#2239, debug: capture and a11y only): with `?mpghosts=N`, the
 * scripted seats have said a few lines, so a shot shows a bubble and the log
 * with no server. `open` opens the field too. Never a way to reach chat itself.
 */
export function pickChatDemo(search: string): false | 'log' | 'open' {
	const word = new URLSearchParams(search).get('mpchatdemo')?.trim().toLowerCase();
	return word === 'open' ? 'open' : word === '1' || word === 'on' ? 'log' : false;
}
