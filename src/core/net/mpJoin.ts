/**
 * `view`: `?mpjoin=on` shows the title's world row and join window (#2213).
 * Kept outside `core/net/mp/` so single player's boot chunk never loads
 * multiplayer code (#1559).
 */
export function pickMpJoin(search: string): boolean {
	return new URLSearchParams(search).get('mpjoin')?.trim().toLowerCase() === 'on';
}
