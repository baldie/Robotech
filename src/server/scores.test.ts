// The relay's high-score board (#1589, Slice 3, written first, #1527). The
// board and its HTTP answers are tested as plain functions; the route on the
// real server over a port the OS picks.
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TIERS } from '../core/combat/damage';
import {
	enforcerCount,
	greenCount,
	pinkCount,
	soldierCount,
	trooperCount
} from '../core/earth/waveCounts';
import { BOARD, killsMost, type BoardView, type ScorePost } from '../core/score/board';
import { scoreOf } from '../core/score/score';
import { LINEUP } from '../core/waves/waves';
import { startMpServer, type MpServer } from './host';
import { originAllowed } from './origins';
import {
	answerScores,
	createPostGate,
	createScoreBoard,
	earthFile,
	fileStore,
	memoryStore,
	POST_GAP_MS,
	SCORE_BODY_MOST,
	type ScoreAsk
} from './scores';

const GAME = 'http://localhost:5173';
const allowed = (o: string | undefined) => originAllowed(o);
const NOW = Date.parse('2026-12-18T09:00:00.000Z');

const post = (over: Partial<ScorePost> = {}): ScorePost => ({
	name: 'Max',
	kills: 7,
	worth: 7 * TIERS.grunt,
	ms: 180_000,
	wave: 3,
	build: '#2067',
	...over
});

let ids = 0;
const board = () => createScoreBoard({ store: memoryStore(), newId: () => `id${++ids}` });

const ask = (over: Partial<ScoreAsk> = {}): ScoreAsk => ({
	method: 'GET',
	origin: GAME,
	address: '1.2.3.4',
	body: '',
	now: NOW,
	...over
});

describe("the relay's board (#1589)", () => {
	it('works the score out itself, never trusting one sent, and dates the line by its own clock', () => {
		const b = board();
		const sent = { ...post(), score: 999_999_999 } as ScorePost;
		const r = b.post(sent, new Date(NOW));
		expect('entry' in r).toBe(true);
		if (!('entry' in r)) return;
		expect(r.entry.score).toBe(scoreOf({ kills: 7, worth: 7 * TIERS.grunt, ms: 180_000 }));
		expect(r.entry).toMatchObject({ name: 'Max', kills: 7, ms: 180_000, wave: 3, build: '#2067' });
		expect(r.entry.date).toBe('2026-12-18T09:00:00.000Z');
		expect(r.rank).toBe(1);
		expect(b.view().top.map((e) => e.id)).toEqual([r.entry.id]);
	});

	it('refuses a vulgar name and an impossible run, keeping nothing', () => {
		const b = board();
		expect(b.post(post({ name: 'a$$' }), new Date(NOW))).toEqual({ refused: 'vulgar' });
		expect(b.post(post({ kills: 500, worth: 3000 }), new Date(NOW))).toEqual({ refused: 'kills' });
		expect(b.view().top).toEqual([]);
	});

	it("counts a Scout as half a kill on Earth's board, whether the page says how many or not (#3417)", () => {
		const earth = () => createScoreBoard({ list: 'earth', newId: () => 'e' });
		const score = (over: Partial<ScorePost>) => {
			const r = earth().post(
				post({ kills: 5, worth: 5 * TIERS.grunt, wave: 2, ...over }),
				new Date(NOW)
			);
			return 'entry' in r ? r.entry.score : r.refused;
		};
		const five = scoreOf({ kills: 5, worth: 5 * TIERS.grunt, ms: 180_000, scouts: 5 });
		expect(five).toBeLessThan(3000);
		expect(score({ scouts: 5 })).toBe(five);
		// A page from before it says nothing: all it brought down there were Scouts.
		expect(score({})).toBe(five);
	});

	it("accepts a wave 19 Earth run with all bigger Invid (Soldier, Troopers, Enforcer, both Royals) on the relay's Earth board (#3745)", () => {
		const earth = createScoreBoard({ list: 'earth', newId: () => 'w19' });
		const city = LINEUP.flat().length;
		const bigger = Array.from(
			{ length: 19 },
			(_, k) => soldierCount(k) + trooperCount(k) + enforcerCount(k) + pinkCount(k) + greenCount(k)
		).reduce((a, b) => a + b);
		const kills = killsMost(19, 'earth');
		const scouts = kills - city - bigger;
		const worth =
			(city + scouts) * TIERS.grunt +
			Array.from(
				{ length: 19 },
				(_, k) =>
					soldierCount(k) * TIERS.grunt +
					trooperCount(k) * 2 * TIERS.grunt +
					enforcerCount(k) * TIERS.leader +
					(pinkCount(k) + greenCount(k)) * 5 * TIERS.grunt
			).reduce((a, b) => a + b);
		const run = post({ kills, scouts, worth, wave: 19, ms: kills * 5_000, build: '#3745' });
		const res = earth.post(run, new Date(NOW));
		expect('entry' in res).toBe(true);
		if ('entry' in res) expect(res.entry.score).toBe(scoreOf(run));
		expect(earth.post({ ...run, scouts: scouts - 1 }, new Date(NOW))).toEqual({
			refused: 'kills'
		});
	});

	it('trims and tidies the name it keeps, as the page does', () => {
		const r = board().post(post({ name: '  Rick   Hunter ' }), new Date(NOW));
		expect('entry' in r && r.entry.name).toBe('Rick Hunter');
	});

	it('keeps the board in its store, and reads it back on the next start', () => {
		const dir = mkdtempSync(join(tmpdir(), 'hiscores-'));
		try {
			const file = join(dir, 'scores.json');
			const first = createScoreBoard({ store: fileStore(file) });
			first.post(post({ name: 'Lisa' }), new Date(NOW));
			expect(existsSync(file)).toBe(true);
			expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveLength(1);
			const again = createScoreBoard({ store: fileStore(file) });
			expect(again.view().top.map((e) => e.name)).toEqual(['Lisa']);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it('starts empty from a missing or broken file, and drops lines that are not board lines', () => {
		const dir = mkdtempSync(join(tmpdir(), 'hiscores-'));
		try {
			expect(createScoreBoard({ store: fileStore(join(dir, 'none.json')) }).view().top).toEqual([]);
			const broken = join(dir, 'broken.json');
			writeFileSync(broken, '{not json');
			expect(createScoreBoard({ store: fileStore(broken) }).view().top).toEqual([]);
			const odd = join(dir, 'odd.json');
			const good = {
				id: 'a',
				name: 'Max',
				score: 7500,
				kills: 7,
				ms: 1,
				wave: 3,
				date: '2026-12-18T09:00:00.000Z',
				build: ''
			};
			writeFileSync(odd, JSON.stringify([good, { id: 3 }, 'x', null]));
			const read = createScoreBoard({ store: fileStore(odd) }).view();
			expect(read.top.map((e) => e.id)).toEqual(['a']);
			expect(read.floor).toBeNull();
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it('falls back to a direct write and cleans up .next when renameSync fails on overwrite (#2128)', () => {
		const dir = mkdtempSync(join(tmpdir(), 'hiscores-'));
		try {
			const file = join(dir, 'scores.json');
			// Seed an existing file, then simulate a GCSFuse rename-over-existing failure.
			const initial = createScoreBoard({ store: fileStore(file) });
			initial.post(post({ name: 'Lisa' }), new Date(NOW));
			expect(existsSync(file)).toBe(true);

			let renameAttempts = 0;
			const failingRename = fileStore(file, {
				readFileSync,
				writeFileSync,
				rmSync,
				renameSync() {
					renameAttempts++;
					throw Object.assign(new Error('EIO: rename failed on FUSE mount'), { code: 'EIO' });
				}
			});
			const updated = createScoreBoard({ store: failingRename });
			const posted = updated.post(
				post({ name: 'Roy', kills: 7, worth: 7 * TIERS.grunt, ms: 120_000 }),
				new Date(NOW + 1000)
			);
			expect('entry' in posted).toBe(true);
			expect(renameAttempts).toBe(1);

			expect(existsSync(`${file}.next`)).toBe(false);
			const reloaded = createScoreBoard({ store: fileStore(file) });
			expect(reloaded.view().top.map((e) => e.name)).toEqual(['Roy', 'Lisa']);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it('keeps the score in memory and never throws if both temp and direct writes fail (#2128)', () => {
		const writes: string[] = [];
		const brokenStore = fileStore('/mnt/hiscores/hiscores.json', {
			readFileSync,
			renameSync,
			rmSync,
			writeFileSync(target) {
				writes.push(String(target));
				throw Object.assign(new Error('EROFS: read-only file system'), { code: 'EROFS' });
			}
		});
		const b = createScoreBoard({ store: brokenStore, newId: () => 'id-fail' });
		const r = b.post(post({ name: 'Claudia' }), new Date(NOW));
		expect('entry' in r).toBe(true);
		expect(b.view().top.map((e) => e.name)).toEqual(['Claudia']);
		expect(writes).toEqual(['/mnt/hiscores/hiscores.json.next', '/mnt/hiscores/hiscores.json']);
	});
});

describe('the post gate (#1589): one post per address in a while', () => {
	it('holds a second post from the same address, frees it after the gap, and never holds a null one', () => {
		const gate = createPostGate();
		expect(gate.admit('a', NOW)).toBe(true);
		expect(gate.admit('a', NOW + 100)).toBe(false);
		expect(gate.admit('b', NOW + 100)).toBe(true);
		expect(gate.admit('a', NOW + POST_GAP_MS)).toBe(true);
		expect([1, 2, 3].every((i) => gate.admit(null, NOW + i))).toBe(true);
	});
});

describe('/scores over HTTP (#1589)', () => {
	it('GET gives the top 10 and the floor, with CORS for the game only', () => {
		const b = board();
		b.post(post(), new Date(NOW));
		const a = answerScores(ask(), b, allowed, createPostGate());
		expect(a.status).toBe(200);
		expect(a.headers['access-control-allow-origin']).toBe(GAME);
		expect(a.headers['cache-control']).toBe('no-store');
		const view = JSON.parse(a.body) as BoardView;
		expect(view.top).toHaveLength(1);
		expect(view.floor).toBeNull();
	});

	it('refuses an unknown origin, or none, and says nothing of the board', () => {
		const b = board();
		b.post(post({ name: 'Secret' }), new Date(NOW));
		for (const origin of ['https://evil.example', undefined]) {
			for (const method of ['GET', 'POST']) {
				const a = answerScores(
					ask({ origin, method, body: JSON.stringify(post()) }),
					b,
					allowed,
					createPostGate()
				);
				expect(a.status).toBe(403);
				expect(a.body).not.toContain('Secret');
			}
		}
		expect(b.view().top).toHaveLength(1);
	});

	it('POST keeps a run and answers 201 with its line, its rank and the board', () => {
		const b = board();
		const a = answerScores(
			ask({ method: 'POST', body: JSON.stringify(post()) }),
			b,
			allowed,
			createPostGate()
		);
		expect(a.status).toBe(201);
		expect(a.headers['access-control-allow-origin']).toBe(GAME);
		const r = JSON.parse(a.body) as { id: string; rank: number; view: BoardView };
		expect(r.rank).toBe(1);
		expect(r.view.top[0]!.id).toBe(r.id);
	});

	it('POST answers 400 with the reason for a refused run, and for a body that is not a post', () => {
		const b = board();
		const gate = createPostGate();
		const refused = answerScores(
			ask({ method: 'POST', body: JSON.stringify(post({ name: 'f.u.c.k' })), address: null }),
			b,
			allowed,
			gate
		);
		expect(refused.status).toBe(400);
		expect(JSON.parse(refused.body)).toEqual({ refused: 'vulgar' });
		for (const body of ['{nope', '[]', JSON.stringify({ name: 'Max' })]) {
			const a = answerScores(ask({ method: 'POST', body, address: null }), b, allowed, gate);
			expect(a.status, body).toBe(400);
		}
		expect(b.view().top).toEqual([]);
	});

	it('POST answers 413 for a body over the cap and 429 for a second post too soon', () => {
		const b = board();
		const gate = createPostGate();
		const big = JSON.stringify({ ...post(), pad: 'x'.repeat(SCORE_BODY_MOST) });
		expect(answerScores(ask({ method: 'POST', body: big }), b, allowed, gate).status).toBe(413);
		const body = JSON.stringify(post());
		expect(answerScores(ask({ method: 'POST', body }), b, allowed, gate).status).toBe(201);
		expect(answerScores(ask({ method: 'POST', body }), b, allowed, gate).status).toBe(429);
		expect(b.view().top).toHaveLength(1);
	});

	it('answers a preflight for GET and POST with a JSON body, and 405 to anything else', () => {
		const pre = answerScores(ask({ method: 'OPTIONS' }), board(), allowed, createPostGate());
		expect(pre.status).toBe(204);
		expect(pre.headers['access-control-allow-origin']).toBe(GAME);
		expect(pre.headers['access-control-allow-methods']).toMatch(/POST/);
		expect(pre.headers['access-control-allow-headers']).toMatch(/content-type/i);
		expect(answerScores(ask({ method: 'DELETE' }), board(), allowed, createPostGate()).status).toBe(
			405
		);
	});
});

// The route on the real server.
const servers: MpServer[] = [];
afterEach(async () => {
	for (const s of servers.splice(0)) await s.close();
});

function call(
	port: number,
	method: string,
	body?: string,
	path = '/scores'
): Promise<{ status: number; body: string; cors: string | undefined }> {
	return new Promise((done) => {
		const req = request(
			{
				host: '127.0.0.1',
				port,
				path,
				method,
				headers: { origin: GAME, ...(body && { 'content-type': 'application/json' }) }
			},
			(res) => {
				let text = '';
				res.on('data', (c) => (text += String(c)));
				res.on('end', () =>
					done({
						status: res.statusCode ?? 0,
						body: text,
						cors: res.headers['access-control-allow-origin'] as string | undefined
					})
				);
			}
		);
		req.on('error', () => done({ status: 0, body: '', cors: undefined }));
		req.end(body);
	});
}

describe('/scores on the relay (#1589)', () => {
	it("keeps Earth's runs on a list of their own, in a file of their own (#2906)", async () => {
		const server = await startMpServer({
			port: 0,
			scores: memoryStore(),
			earthScores: memoryStore()
		});
		servers.push(server);
		const earth = '/scores/earth';
		const posted = await call(server.port, 'POST', JSON.stringify(post({ name: 'Rand' })), earth);
		expect(posted.status).toBe(201);
		const names = async (path: string) =>
			(JSON.parse((await call(server.port, 'GET', undefined, path)).body) as BoardView).top.map(
				(e) => e.name
			);
		expect(await names(earth)).toEqual(['Rand']);
		expect(await names('/scores')).toEqual([]);
		expect((await call(server.port, 'GET', undefined, '/scores/mars')).status).toBe(404);
		expect(earthFile('/data/scores.json')).toBe('/data/scores.earth.json');
		expect(earthFile('/data/scores')).toBe('/data/scores.earth');
	});

	it('a post goes on the board, and the next GET shows it', async () => {
		const server = await startMpServer({ port: 0, scores: memoryStore() });
		servers.push(server);
		const empty = await call(server.port, 'GET');
		expect(empty.status).toBe(200);
		expect(JSON.parse(empty.body)).toEqual({ top: [], floor: null });
		const posted = await call(server.port, 'POST', JSON.stringify(post({ name: 'Minmei' })));
		expect(posted.status).toBe(201);
		expect(posted.cors).toBe(GAME);
		const after = JSON.parse((await call(server.port, 'GET')).body) as BoardView;
		expect(after.top.map((e) => e.name)).toEqual(['Minmei']);
		expect(after.top.length).toBeLessThanOrEqual(BOARD.show);
	});

	it('refuses a body over the cap, keeping nothing', async () => {
		const server = await startMpServer({ port: 0, scores: memoryStore() });
		servers.push(server);
		const r = await call(server.port, 'POST', 'x'.repeat(SCORE_BODY_MOST * 64));
		expect(r.status).toBe(413);
		expect(JSON.parse((await call(server.port, 'GET')).body)).toEqual({ top: [], floor: null });
	});
});
