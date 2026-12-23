/**
 * `sim`: `?mpworld=on` lists the shared worlds on the title (#2434, multiplayer
 * spec phase 4b): the server steps one world for everybody in it, instead of
 * passing on what each page says of itself. Outside `core/net/mp/`, so single
 * player's boot chunk never loads multiplayer code (#1559).
 */
export function pickMpWorld(search: string): boolean {
	return new URLSearchParams(search).get('mpworld')?.trim().toLowerCase() === 'on';
}
