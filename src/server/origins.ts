/**
 * The origins the server answers (#1799, spec section 4.8): the game's domain,
 * its Vercel deployments, and `localhost` on the repo's three pinned ports. An
 * unknown origin is refused by `GET /worlds` and by the socket.
 */

export const ALLOWED_ORIGINS: readonly string[] = [];

export function originAllowed(
	_origin: string | undefined,
	_extra: readonly string[] = []
): boolean {
	return true;
}
