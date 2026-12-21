// The title asks the multiplayer relay for its world list on every load (#2258).
// Checks that fail on any console error (the visual check, the boot check) answer
// for the relay instead, with no worlds: a cold, slow or down relay is not a broken
// build, and a live list would change the title's pixels from run to run.
import type { Page } from 'playwright';
import { MP_RELAY_URL } from '../../src/core/net/host.ts';

/** The relay's HTTP origin, as the title's `GET /worlds` reaches it. */
export const RELAY_ORIGIN = MP_RELAY_URL.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');

/** The fixed answer: no worlds, so the row reads "No worlds yet" and opens no socket. */
export const NO_WORLDS = JSON.stringify({ playing: 0, worlds: [] });

/** Answers every request to the relay with `NO_WORLDS` on this page. */
export async function answerRelay(page: Page): Promise<void> {
	await page.route(
		(url) => url.origin === RELAY_ORIGIN,
		(route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				headers: { 'access-control-allow-origin': '*' },
				body: NO_WORLDS
			})
	);
}
