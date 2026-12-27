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
 * `sim`: `?mpcoop=off` lists the quiet shared worlds, that no Intruder comes in.
 * Without it the title lists the ones the waves come in, for everybody in them
 * (#3030, multiplayer spec phase 5; standard since #3291, kept by David).
 * Nothing without the shared world: `?mpworld=off` never gets one with waves.
 */
export function pickMpCoop(search: string): boolean {
	const said = new URLSearchParams(search).get('mpcoop')?.trim().toLowerCase();
	return said !== 'off' && pickMpWorld(search);
}
