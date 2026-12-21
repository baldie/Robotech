/**
 * `view`: `?mpchat=on` turns on multiplayer chat (#2239, spec section 10,
 * phase 3). It stacks on `mpjoin` (#2213): with that off there is no world to
 * talk in, so it does nothing. Kept outside `core/net/mp/` so single player's
 * boot chunk never loads multiplayer code (#1559).
 */
export function pickMpChat(_search: string): boolean {
	// Stub (#2239 test-first): the switch lands with its code.
	return false;
}
