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
const scoreRow = (
	id: string,
	name: string,
	score: number,
	kills: number,
	ms: number,
	wave: number
) => ({
	id,
	name,
	score,
	kills,
	ms,
	wave,
	date: '2026-12-30T10:00:00.000Z',
	build: '#4495'
});

const SAMPLE_SCORES = {
	'/scores': {
		top: [
			scoreRow('c1', 'Rick', 42_600, 48, 412_000, 6),
			scoreRow('c2', 'Max', 38_900, 44, 389_000, 6),
			scoreRow('c3', 'Roy', 34_100, 39, 355_000, 5),
			scoreRow('c4', 'Lisa', 29_400, 35, 321_000, 5),
			scoreRow('c5', 'Miriya', 26_800, 31, 298_000, 4),
			scoreRow('c6', 'Ben', 22_500, 27, 274_000, 4),
			scoreRow('c7', 'Claudia', 19_200, 23, 245_000, 3),
			scoreRow('c8', 'Sammie', 15_700, 19, 212_000, 3),
			scoreRow('c9', 'Vanessa', 12_300, 15, 184_000, 2),
			scoreRow('c10', 'Kim', 9_800, 12, 156_000, 2)
		],
		floor: null
	},
	'/scores/earth': {
		top: [
			scoreRow('e1', 'Scott', 51_200, 62, 540_000, 8),
			scoreRow('e2', 'Rand', 44_800, 55, 495_000, 7),
			scoreRow('e3', 'Rook', 39_100, 48, 460_000, 6),
			scoreRow('e4', 'Lancer', 33_500, 41, 410_000, 5),
			scoreRow('e5', 'Annie', 28_900, 35, 370_000, 4)
		],
		floor: null
	},
	'/scores/speed8': {
		top: [
			scoreRow('s1', 'Scott', 48_000, 80, 912_400, 8),
			scoreRow('s2', 'Rand', 46_200, 80, 985_100, 8),
			scoreRow('s3', 'Rook', 44_900, 80, 1_042_600, 8)
		],
		floor: null
	},
	'/scores/speed': {
		top: [
			scoreRow('t1', 'Rick', 24_000, 32, 214_500, 3),
			scoreRow('t2', 'Max', 22_800, 32, 238_200, 3)
		],
		floor: null
	}
} as const;

/** What the title's Top scores panel is told (#4496): sample top-10 rows, empty boards, or unreachable. */
export type Scores = 'sample' | 'empty' | 'down';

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
export async function answerRelay(
	page: Page,
	servers: Servers = 'none',
	scores?: Scores
): Promise<void> {
	const worlds = ANSWERS[servers];
	const scoreMode: Scores = scores ?? (servers === 'down' ? 'down' : 'sample');
	await page.route(
		(url) => url.origin === RELAY_ORIGIN,
		(route) => {
			const path = new URL(route.request().url()).pathname;
			if (path === '/scores' || path.startsWith('/scores/')) {
				if (scoreMode === 'down') return route.abort();
				const board =
					scoreMode === 'empty'
						? { top: [], floor: null }
						: (SAMPLE_SCORES[path as keyof typeof SAMPLE_SCORES] ?? { top: [], floor: null });
				return route.fulfill({
					status: 200,
					contentType: 'application/json',
					headers: { 'access-control-allow-origin': '*' },
					body: JSON.stringify(board)
				});
			}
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
