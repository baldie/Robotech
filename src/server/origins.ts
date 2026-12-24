/**
 * The origins the server answers (#1799, spec section 4.8): the game's address
 * (robocross.vercel.app, #2767) and its old one, its Vercel deployments, and
 * `localhost` on the repo's three pinned ports. An unknown origin is refused by
 * `GET /worlds` and by the socket. A host may name more (`MP_ORIGINS`,
 * src/server/main.ts): a machine on the same network.
 */

export const ALLOWED_ORIGINS: readonly string[] = [
	'https://robocross.vercel.app',
	'https://robotech.baldie.ai',
	'https://robotech-git-main-david-baldie-s-projects.vercel.app',
	'http://localhost:5173',
	'http://localhost:4173',
	'http://localhost:4180'
];

/** A Vercel deployment of the game: its preview URLs, under David's team only. */
const VERCEL = /^https:\/\/robotech-[a-z0-9-]+-david-baldie-s-projects\.vercel\.app$/;

export function originAllowed(origin: string | undefined, extra: readonly string[] = []): boolean {
	if (!origin) return false;
	return ALLOWED_ORIGINS.includes(origin) || VERCEL.test(origin) || extra.includes(origin);
}
