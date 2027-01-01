/**
 * `view`: `?mpchat=off` is the kill switch for multiplayer chat (#2239, spec
 * section 10, phase 3; standard since #3020) in a world joined from the title. Kept outside `core/net/mp/` so single player's boot chunk
 * never loads multiplayer code (#1559).
 */
export function pickMpChat(search: string): boolean {
	const raw = new URLSearchParams(search).get('mpchat')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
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

/** `?mplobbydemo=alone|three` (#4494, debug: capture and a11y only): the lobby's page over scripted players, with no server. */
export function pickLobbyDemo(search: string): false | 'alone' | 'three' {
	const word = new URLSearchParams(search).get('mplobbydemo')?.trim().toLowerCase();
	return word === 'alone' || word === 'three' ? word : false;
}
