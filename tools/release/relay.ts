// The title asks the multiplayer relay for its world list on every load (#2258).
// Checks that fail on any console error (the visual check, the boot check) answer
// for the relay instead, with no worlds: a cold, slow or down relay is not a broken
// build, and a live list would change the title's pixels from run to run.
import type { Page } from 'playwright';
import { MP_RELAY_URL } from '../../src/core/net/host.ts';

/** The relay's HTTP origin, as the title's `GET /worlds` reaches it. */
export const RELAY_ORIGIN = MP_RELAY_URL.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');

const OFFERS = [{ biome: 'City', create: 'city' }, { biome: 'Earth' }];
const world = (id: string, wave: number, playing: number, lobby = false) => ({
	...{ id, biome: 'City', wave, playing, seats: 8, taken: [], ...(lobby ? { lobby } : {}) }
});

/** What the title is told (#4495): no servers, so it opens no socket; some; more than fit; or nothing at all. */
const ANSWERS = {
	none: [],
	some: [world('a', 3, 4), world('b', 1, 2, true)],
	many: [
		world('a', 3, 4),
		world('b', 1, 2, true),
		world('c', 7, 8),
		world('d', 9, 5),
		world('e', 12, 1)
	],
	down: null
};
export type Servers = keyof typeof ANSWERS;

/** Answers every request to the relay on this page, with no servers unless told otherwise. */
export async function answerRelay(page: Page, servers: Servers = 'none'): Promise<void> {
	const worlds = ANSWERS[servers];
	await page.route(
		(url) => url.origin === RELAY_ORIGIN,
		(route) => {
			if (!worlds) return route.abort();
			return route.fulfill({
				status: 200,
				contentType: 'application/json',
				headers: { 'access-control-allow-origin': '*' },
				body: JSON.stringify({ playing: 0, worlds, offers: OFFERS })
			});
		}
	);
}
