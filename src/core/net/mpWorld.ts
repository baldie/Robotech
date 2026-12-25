/**
 * `sim`: `?mpworld=off` lists the relay's worlds on the title, where the
 * server only passes on what each page says of itself. Without it the title
 * lists the shared worlds (#2434, multiplayer spec phase 4b; standard since
 * #3023, kept by David): the server steps one world for everybody in it.
 * Outside `core/net/mp/`, so single player's boot chunk never loads
 * multiplayer code (#1559).
 */
export function pickMpWorld(search: string): boolean {
	return new URLSearchParams(search).get('mpworld')?.trim().toLowerCase() !== 'off';
}

/**
 * `sim`: `?mpcoop=on` (Options > Experimental, #3030) lists the shared worlds
 * the waves come in, in place of the quiet ones. Nothing without the shared world.
 */
export function pickMpCoop(search: string): boolean {
	const said = new URLSearchParams(search).get('mpcoop')?.trim().toLowerCase();
	return said === 'on' && pickMpWorld(search);
}
