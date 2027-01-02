// The relay's keep of David's sessions (#3864, written first, #1527): who may
// post, what is refused, what is dropped at the limit, and that a live co-op
// game on the same server never waits for any of it.
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isPart, LIVE_ORIGINS, TIMINGS } from '../core/timings/part';
import { part } from '../core/timings/part.fixture';
import { startMpServer, type MpServer } from './host';
import { originAllowed } from './origins';
import { createPostGate } from './scores';
import {
	answerTimings,
	createTimingsBox,
	folderFiles,
	KEEP,
	memoryFiles,
	timingsFolder,
	type TimingsAsk,
	type TimingsFiles
} from './timings';

const LIVE = LIVE_ORIGINS[0]!;
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-30T04:00:00Z');
const allowed = (o: string | undefined) => originAllowed(o);
const id = (n: number) => n.toString(16).padStart(12, '0');

const ask = (over: Partial<TimingsAsk> = {}): TimingsAsk => ({
	method: 'POST',
	origin: LIVE,
	address: null,
	body: JSON.stringify(part()),
	day: null,
	now: NOW,
	...over
});
const setup = (files = memoryFiles()) => {
	const box = createTimingsBox(files);
	const gate = createPostGate();
	return {
		files,
		box,
		say: (over: Partial<TimingsAsk> = {}) => answerTimings(ask(over), box, allowed, gate)
	};
};

describe('the relay keeps a session for Mach (#3864)', () => {
	it("takes a part with the chip's own speed and gives it back, and one without it still (#4561)", async () => {
		const { say } = setup();
		const timed = { ...part(), stretches: [{ ...part().stretches[0]!, chip: 0.31 }] };
		expect((await say({ body: JSON.stringify(timed) })).status).toBe(201);
		const before = JSON.stringify({ ...part(), id: id(9) });
		expect((await say({ body: before, now: NOW + 10_000 })).status).toBe(201);
		const day = await say({ method: 'GET', day: '2026-12-30' });
		const kept = day.body
			.trim()
			.split('\n')
			.map((l) => JSON.parse(l) as { stretches: { chip?: number }[] });
		expect(kept.map((p) => p.stretches[0]!.chip)).toEqual([0.31, undefined]);
	});

	it('takes a part from the live game and gives it back by its day', async () => {
		const { say } = setup();
		const posted = await say();
		expect(posted.status).toBe(201);
		expect(posted.headers['access-control-allow-origin']).toBe(LIVE);
		const days = await say({ method: 'GET' });
		expect(JSON.parse(days.body)).toEqual({ days: [{ day: '2026-12-30', parts: 1 }] });
		const day = await say({ method: 'GET', day: '2026-12-30' });
		expect(day.status).toBe(200);
		expect(
			day.body
				.trim()
				.split('\n')
				.map((l) => JSON.parse(l) as unknown)
		).toEqual([part()]);
	});

	it('takes the same part once: a resend after a lost answer adds nothing', async () => {
		const { say, files } = setup();
		expect((await say()).status).toBe(201);
		expect((await say()).status).toBe(200);
		expect(await files.list()).toHaveLength(1);
	});

	it('refuses a post from any page but the live game: local, a preview, a stranger, none', async () => {
		const { say, files } = setup();
		expect((await say()).status).toBe(201);
		for (const origin of [
			'http://localhost:4173',
			'https://robotech-git-x-david-baldie-s-projects.vercel.app',
			'https://evil.example',
			undefined
		])
			expect((await say({ origin, body: JSON.stringify(part({ part: 1 })) })).status).toBe(403);
		expect((await say({ method: 'GET', origin: 'https://evil.example' })).status).toBe(403);
		expect(await files.list()).toHaveLength(1);
	});

	it('is read with a plain GET, no origin said; a post still says one (Mach, #3864)', async () => {
		const { say } = setup();
		expect((await say()).status).toBe(201);
		const days = await say({ method: 'GET', origin: undefined });
		expect(days.status).toBe(200);
		expect(days.headers['access-control-allow-origin']).toBeUndefined();
		expect((await say({ method: 'GET', day: '2026-12-30', origin: undefined })).status).toBe(200);
		expect((await say({ origin: undefined, body: JSON.stringify(part({ part: 1 })) })).status).toBe(
			403
		);
	});

	it('refuses what is no part, too large, or from a day it cannot be', async () => {
		const { say, files } = setup();
		for (const body of [
			'{nope',
			'[]',
			JSON.stringify({ ...part(), name: 'Rick' }),
			JSON.stringify(part({ day: '2026-10-01' })),
			JSON.stringify(part({ day: '2027-02-01' }))
		])
			expect((await say({ body })).status, body.slice(0, 40)).toBe(400);
		expect((await say({ body: 'x'.repeat(TIMINGS.bytes + 1) })).status).toBe(413);
		expect((await say({ method: 'DELETE' })).status).toBe(405);
		expect(await files.list()).toEqual([]);
	});

	it('holds one address to its pace, and everybody together to a day’s worth', async () => {
		const { say, files } = setup();
		const nth = (n: number) => JSON.stringify(part({ id: id(n) }));
		expect((await say({ address: '1.2.3.4', body: nth(1) })).status).toBe(201);
		expect((await say({ address: '1.2.3.4', body: nth(2) })).status).toBe(429);
		for (let n = 10; n < 10 + KEEP.partsADay - 1; n++)
			expect((await say({ address: `9.9.9.${n}`, body: nth(n) })).status).toBe(201);
		expect((await say({ address: '5.5.5.5', body: nth(500) })).status).toBe(429);
		// A restart does not forget the day's count.
		const again = setup(files);
		expect((await again.say({ body: nth(501) })).status).toBe(429);
		expect((await again.say({ body: nth(502), now: NOW + DAY })).status).toBe(201);
		expect(await files.list()).toHaveLength(KEEP.partsADay + 1);
	});

	it('keeps thirty days and drops the oldest', async () => {
		const { box, files } = setup();
		const on = (days: number) => {
			const now = NOW + days * DAY;
			return box.post(part({ id: id(days), day: new Date(now).toISOString().slice(0, 10) }), now);
		};
		for (let d = 0; d < KEEP.days + 3; d++) expect(await on(d)).toBe('kept');
		const days = (await box.days(NOW + (KEEP.days + 2) * DAY))!;
		expect(days).toHaveLength(KEEP.days);
		expect(days.map((d) => d.day)).not.toContain('2026-12-30');
		expect(await files.list()).toHaveLength(KEEP.days);
	});

	it('at its size limit drops the oldest first, counting what a restart finds', async () => {
		const files = memoryFiles();
		// Two old files that say they are half the limit each.
		const half = KEEP.bytes / 2;
		await files.write(`2026-12-20_${id(1)}_0_${half}.json`, '{}');
		await files.write(`2026-12-21_${id(2)}_0_${half}.json`, '{}');
		await files.write('hiscores.json', '[]');
		const { box } = setup(files);
		expect(await box.post(part(), NOW)).toBe('kept');
		const left = await files.list();
		expect(left.some((f) => f.startsWith('2026-12-20'))).toBe(false);
		expect(left.some((f) => f.startsWith('2026-12-21'))).toBe(true);
		expect(left).toContain('hiscores.json');
		expect(left).toHaveLength(3);
	});

	it('a store that fails answers 503 and is tried again next time', async () => {
		let broken = true;
		const real = memoryFiles();
		const files: TimingsFiles = {
			...real,
			list: () => (broken ? Promise.reject(new Error('no bucket')) : real.list()),
			write: (n, t) => (broken ? Promise.reject(new Error('no bucket')) : real.write(n, t))
		};
		const { say } = setup(files);
		expect((await say()).status).toBe(503);
		broken = false;
		expect((await say()).status).toBe(201);
	});

	it('a flood of reads runs out, so it cannot run up a bill', async () => {
		const { say } = setup();
		expect((await say()).status).toBe(201);
		let last = 0;
		for (let n = 0; n <= KEEP.readsADay; n++)
			last = (await say({ method: 'GET', day: '2026-12-30' })).status;
		expect(last).toBe(429);
		expect((await say({ method: 'GET', day: '2026-12-30', now: NOW + DAY })).status).toBe(200);
	});

	it('gives back only parts, whatever else the folder holds, and no path of the asker’s', async () => {
		const files = memoryFiles();
		const { say } = setup(files);
		await files.write(`2026-12-30_${id(7)}_0_9.json`, '{"name":1}');
		expect((await say()).status).toBe(201);
		const day = await say({ method: 'GET', day: '2026-12-30' });
		const lines = day.body
			.trim()
			.split('\n')
			.map((l) => JSON.parse(l) as unknown);
		expect(lines).toHaveLength(1);
		expect(lines.every(isPart)).toBe(true);
		expect((await say({ method: 'GET', day: '../hiscores.json' })).status).toBe(400);
	});
});

const servers: MpServer[] = [];
const folders: string[] = [];
afterEach(async () => {
	for (const s of servers.splice(0)) await s.close();
	for (const f of folders.splice(0)) rmSync(f, { recursive: true, force: true });
});

function call(port: number, method: string, path: string, body?: string) {
	return new Promise<{ status: number; body: string }>((done) => {
		const req = request(
			{ host: '127.0.0.1', port, path, method, headers: { origin: LIVE } },
			(res) => {
				let text = '';
				res.on('data', (c) => (text += String(c)));
				res.on('end', () => done({ status: res.statusCode ?? 0, body: text }));
			}
		);
		req.on('error', () => done({ status: 0, body: '' }));
		req.end(body);
	});
}

describe('/timings on the relay (#3864)', () => {
	it('keeps a part as a file beside the high scores, and a new server finds it', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'timings-'));
		folders.push(dir);
		const folder = timingsFolder(join(dir, 'hiscores.json'));
		expect(folder).toBe(join(dir, 'timings'));
		const start = async () => {
			const server = await startMpServer({ port: 0, timings: folderFiles(folder) });
			servers.push(server);
			return server.port;
		};
		const today = part({ day: new Date().toISOString().slice(0, 10) });
		const first = await start();
		expect((await call(first, 'POST', '/timings', JSON.stringify(today))).status).toBe(201);
		expect(readdirSync(folder)).toHaveLength(1);
		const second = await start();
		const { days } = JSON.parse((await call(second, 'GET', '/timings')).body) as {
			days: { day: string }[];
		};
		const day = await call(second, 'GET', `/timings?day=${days[0]!.day}`);
		expect(JSON.parse(day.body)).toEqual(today);
	});

	it('refuses a body over the cap without keeping it', async () => {
		const server = await startMpServer({ port: 0, timings: memoryFiles() });
		servers.push(server);
		const big = await call(server.port, 'POST', '/timings', 'x'.repeat(TIMINGS.bytes * 20));
		expect(big.status).toBe(413);
	});

	it('a store that never answers holds up neither the game’s ticks nor another ask', async () => {
		const never = new Promise<never>(() => {});
		const files: TimingsFiles = { ...memoryFiles(), list: () => never, write: () => never };
		const server = await startMpServer({ port: 0, timings: files });
		servers.push(server);
		const statuses: number[] = [];
		for (let n = 0; n < KEEP.busy + 4; n++)
			void call(server.port, 'POST', '/timings', JSON.stringify(part({ id: id(n) }))).then((r) =>
				statuses.push(r.status)
			);
		const before = server.ticks;
		await expect.poll(() => server.ticks - before).toBeGreaterThan(10);
		expect((await call(server.port, 'GET', '/health')).status).toBe(200);
		// Past what it will hold at once, it says so at once.
		await expect.poll(() => statuses.length).toBeGreaterThanOrEqual(4);
		expect(statuses).toEqual([503, 503, 503, 503]);
	});
});
