/**
 * David's sessions, as the relay keeps them for Mach (#3864): `POST /timings`
 * takes one part of a session (core/timings/part) from the live game, `GET
 * /timings` lists the days it holds and `GET /timings?day=2026-12-30` gives a
 * day's parts, one JSON a line.
 *
 * Anyone could post one: the unlock is not security (core/devDevice). So a part
 * must be exactly the fixed list, and what comes in and goes out is counted: a
 * day takes `partsADay` from everybody together and gives out `readsADay`,
 * which keeps ordinary use far inside the free allowances and slows a flood. The
 * writes are counted from the files, so a restart does not reset them.
 *
 * It shares its process with live co-op worlds, so nothing here waits on the
 * disk in line: each file is small, one ask is worked on at a time, and past
 * `busy` waiting it says so at once.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDay, isPart, LIVE_ORIGINS, TIMINGS } from '../core/timings/part';
import type { TimingsPart } from '../core/timings/part';
import type { HttpAnswer } from './http';
import type { PostGate } from './scores';

export const KEEP = {
	days: 30,
	bytes: 50 * 1024 * 1024,
	/** Five hours of play. A month of it, at two writes a file, is under the free 5,000. */
	partsADay: 64,
	/**
	 * Files read a day, and the bytes given out: well inside the free allowances, over a
	 * whole week's reading. Counted in memory, so a restart starts the day's count again.
	 */
	readsADay: 600,
	readBytesADay: 10 * 1024 * 1024,
	/** Asks being worked on at once. */
	busy: 8
} as const;

/** Where the parts are kept: one small file each. */
export interface TimingsFiles {
	list(): Promise<readonly string[]>;
	read(name: string): Promise<string>;
	write(name: string, text: string): Promise<void>;
	remove(name: string): Promise<void>;
}

/** Kept in memory: gone when the process ends. */
export function memoryFiles(): TimingsFiles {
	const files = new Map<string, string>();
	return {
		list: () => Promise.resolve([...files.keys()]),
		read: (name) => Promise.resolve(files.get(name) ?? ''),
		write: (name, text) => Promise.resolve(void files.set(name, text)),
		remove: (name) => Promise.resolve(void files.delete(name))
	};
}

/** Kept in a folder, made at the first write. */
export function folderFiles(path: string): TimingsFiles {
	return {
		async list() {
			try {
				return await readdir(path);
			} catch (e) {
				if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
				throw e;
			}
		},
		read: (name) => readFile(join(path, name), 'utf8'),
		async write(name, text) {
			await mkdir(path, { recursive: true });
			await writeFile(join(path, name), text);
		},
		remove: (name) => rm(join(path, name), { force: true })
	};
}

/** The sessions' folder, beside the high scores' file. */
export const timingsFolder = (scoresFile: string): string => join(dirname(scoresFile), 'timings');

/** `2026-12-30_0123456789ab_0_5120.json`: the day it came in, whose it is, and its size, so a restart reads no file to count them. */
const NAME = /^(\d{4}-\d{2}-\d{2})_([0-9a-f]{12}_\d{1,3})_(\d{1,9})\.json$/;
interface Held {
	readonly name: string;
	readonly day: string;
	readonly key: string;
	readonly bytes: number;
}
function heldAs(name: string): Held | null {
	const m = NAME.exec(name);
	return m && { name, day: m[1]!, key: m[2]!, bytes: Number(m[3]) };
}

const DAY_MS = 86_400_000;
const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

export type Kept = 'kept' | 'known' | 'day' | 'full' | 'busy';

export interface TimingsBox {
	/** `day`: played on a day it cannot be. `full`: the day has taken all it will. */
	post(part: TimingsPart, now: number): Promise<Kept>;
	/** The days it holds, and how many parts of each. */
	days(now: number): Promise<readonly { readonly day: string; readonly parts: number }[] | null>;
	/** A day's parts, one JSON a line; null when the day's reading is used up. */
	day(day: string, now: number): Promise<string | null>;
}

export function createTimingsBox(files: TimingsFiles): TimingsBox {
	/** What is held, oldest first; null until the folder has been read. */
	let held: Held[] | null = null;
	let line: Promise<unknown> = Promise.resolve();
	let waiting = 0;
	let given = { day: '', files: 0, bytes: 0 };

	/** One at a time, and a few in line at most: null past that. */
	const inLine = <T>(work: () => Promise<T>): Promise<T> | null => {
		if (waiting >= KEEP.busy) return null;
		waiting++;
		const done = line.then(work).finally(() => waiting--);
		line = done.catch(() => {});
		return done;
	};
	const known = async (): Promise<Held[]> =>
		(held ??= (await files.list())
			.map(heldAs)
			.filter((f) => f !== null)
			.sort((a, b) => (a.name < b.name ? -1 : 1)));
	/** Drops what is past its days, then the oldest until `coming` more bytes fit. */
	const tidy = async (now: number, coming = 0) => {
		const list = await known();
		const oldest = utcDay(now - (KEEP.days - 1) * DAY_MS);
		let bytes = list.reduce((sum, f) => sum + f.bytes, coming);
		while (list.length && (list[0]!.day < oldest || bytes > KEEP.bytes)) {
			await files.remove(list[0]!.name);
			bytes -= list.shift()!.bytes;
		}
		return list;
	};
	/** Counts what goes out; false once the day's is used up. */
	const give = (now: number, count: number, bytes: number) => {
		const day = utcDay(now);
		if (given.day !== day) given = { day, files: 0, bytes: 0 };
		if (given.files + count > KEEP.readsADay || given.bytes + bytes > KEEP.readBytesADay)
			return false;
		given.files += count;
		given.bytes += bytes;
		return true;
	};
	const busy = () => Promise.reject(new Error('busy'));

	return {
		post: (part, now) =>
			inLine<Kept>(async () => {
				const played = Date.parse(part.day);
				if (played > now + 2 * DAY_MS || played < now - (KEEP.days + 2) * DAY_MS) return 'day';
				const text = JSON.stringify(part);
				const bytes = Buffer.byteLength(text);
				const key = `${part.id}_${part.part}`;
				const day = utcDay(now);
				const list = await known();
				if (list.some((f) => f.key === key)) return 'known';
				if (list.filter((f) => f.day === day).length >= KEEP.partsADay) return 'full';
				await tidy(now, bytes);
				const name = `${day}_${key}_${bytes}.json`;
				await files.write(name, text);
				list.push({ name, day, key, bytes });
				return 'kept';
			}) ?? Promise.resolve('busy'),
		days: (now) =>
			inLine(async () => {
				const counts = new Map<string, number>();
				for (const f of await tidy(now)) counts.set(f.day, (counts.get(f.day) ?? 0) + 1);
				const days = [...counts].map(([day, parts]) => ({ day, parts }));
				return give(now, 1, JSON.stringify(days).length) ? days : null;
			}) ?? busy(),
		day: (day, now) =>
			inLine(async () => {
				const wanted = (await tidy(now)).filter((f) => f.day === day);
				const bytes = wanted.reduce((sum, f) => sum + f.bytes, 0);
				if (!give(now, Math.max(1, wanted.length), bytes)) return null;
				let out = '';
				for (const f of wanted) {
					const part = parsed(await files.read(f.name));
					if (isPart(part)) out += `${JSON.stringify(part)}\n`;
				}
				return out;
			}) ?? busy()
	};
}

function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

export interface TimingsAsk {
	readonly method: string;
	readonly origin: string | undefined;
	readonly address: string | null;
	readonly body: string;
	/** `?day=`, for one day's parts. */
	readonly day: string | null;
	readonly now: number;
}

const TEXT = { 'content-type': 'text/plain; charset=utf-8' };
const STATUS: Readonly<Record<Kept, number>> = {
	kept: 201,
	known: 200,
	day: 400,
	full: 429,
	busy: 503
};

export async function answerTimings(
	ask: TimingsAsk,
	box: TimingsBox,
	allowed: (origin: string | undefined) => boolean,
	gate: PostGate
): Promise<HttpAnswer> {
	const posting = ask.method === 'POST';
	// Only the live game sends. The game's other pages may read, and so may a plain GET that names no page.
	if (
		posting
			? !LIVE_ORIGINS.includes(ask.origin ?? '')
			: ask.origin !== undefined && !allowed(ask.origin)
	)
		return { status: 403, headers: TEXT, body: 'origin not allowed' };
	const say = (status: number, body: string, type: Readonly<Record<string, string>> = TEXT) => ({
		status,
		headers: {
			...type,
			'cache-control': 'no-store',
			...(ask.origin !== undefined && { 'access-control-allow-origin': ask.origin }),
			vary: 'Origin'
		},
		body
	});
	try {
		if (posting) {
			if (Buffer.byteLength(ask.body) > TIMINGS.bytes) return say(413, 'too large');
			const part = parsed(ask.body);
			if (!isPart(part)) return say(400, 'not a part');
			if (!gate.admit(ask.address, ask.now)) return say(429, 'one at a time');
			const kept = await box.post(part, ask.now);
			return say(STATUS[kept], kept);
		}
		if (ask.method !== 'GET') return say(405, 'GET or POST only');
		if (ask.day === null) {
			const days = await box.days(ask.now);
			return days
				? say(200, JSON.stringify({ days }), { 'content-type': 'application/json' })
				: say(429, 'read enough today');
		}
		if (!isDay(ask.day)) return say(400, 'not a day');
		const lines = await box.day(ask.day, ask.now);
		return lines === null
			? say(429, 'read enough today')
			: say(200, lines, { 'content-type': 'application/x-ndjson' });
	} catch (e) {
		// The store is away, or too much is in line: the page keeps its part for next time.
		console.warn('Timings: could not answer', e);
		return say(503, 'try later');
	}
}
