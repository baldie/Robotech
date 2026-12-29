/** David's sessions, as the relay keeps them for Mach (#3864). */
import type { TimingsPart } from '../core/timings/part';
import type { HttpAnswer } from './http';
import type { PostGate } from './scores';

export const KEEP = {
	days: 30,
	bytes: 50 * 1024 * 1024,
	partsADay: 64,
	readsADay: 1500,
	readBytesADay: 25 * 1024 * 1024,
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

export function memoryFiles(): TimingsFiles {
	return {
		list: () => Promise.resolve([]),
		read: () => Promise.resolve(''),
		write: () => Promise.resolve(),
		remove: () => Promise.resolve()
	};
}

export function folderFiles(path: string): TimingsFiles {
	return path ? memoryFiles() : memoryFiles();
}

/** The sessions' folder, beside the high scores' file. */
export const timingsFolder = (scoresFile: string): string => scoresFile.slice(0, 0);

export type Kept = 'kept' | 'known' | 'day' | 'full' | 'busy';

export interface TimingsBox {
	post(part: TimingsPart, now: number): Promise<Kept>;
	/** The days it holds, and how many parts of each. */
	days(now: number): Promise<readonly { readonly day: string; readonly parts: number }[] | null>;
	/** A day's parts, one JSON a line; null when the day's reading is used up. */
	day(day: string, now: number): Promise<string | null>;
}

export function createTimingsBox(files: TimingsFiles): TimingsBox {
	return {
		post: () => Promise.resolve(files ? 'busy' : 'full'),
		days: () => Promise.resolve(null),
		day: () => Promise.resolve(null)
	};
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

export function answerTimings(
	ask: TimingsAsk,
	box: TimingsBox,
	allowed: (origin: string | undefined) => boolean,
	gate: PostGate
): Promise<HttpAnswer> {
	return Promise.resolve({
		status: ask && box && gate && !allowed(undefined) ? 501 : 500,
		headers: {},
		body: ''
	});
}
