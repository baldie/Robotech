import { describe, expect, it } from 'vitest';
import {
	addCrash,
	clearCrashes,
	CRASH_CAP,
	CRASH_KEY,
	crashKey,
	describeCrash,
	loadCrashes,
	recordCrash,
	reportUrl,
	STACK_MAX,
	topFrame,
	URL_MAX,
	type CrashContext,
	type CrashEntry
} from './crashLog';

const CONTEXT: CrashContext = {
	commit: 'abc1234',
	userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
	screen: '390x844@3',
	time: '2026-12-14T19:00:00.000Z'
};

function fakeStorage() {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		removeItem: (key: string) => void data.delete(key)
	};
}

function errorAt(message: string, frame: string): Error {
	const error = new Error(message);
	error.stack = `Error: ${message}\n    at ${frame}\n    at boot (http://x/bundle/main.js:1:1)`;
	return error;
}

const entry = (message: string, frame = 'f (http://x/a.js:1:2)'): CrashEntry =>
	describeCrash(errorAt(message, frame), CONTEXT);

describe('topFrame', () => {
	it('reads a V8 frame and a Firefox/Safari one, skipping the message', () => {
		expect(topFrame('TypeError: x\n    at f (http://x/a.js:1:2)\n    at g')).toBe(
			'at f (http://x/a.js:1:2)'
		);
		expect(topFrame('f@http://x/a.js:1:2\ng@http://x/b.js:3:4')).toBe('f@http://x/a.js:1:2');
		expect(topFrame('')).toBe('');
	});
});

describe('describeCrash', () => {
	it('keeps the message, a trimmed stack and the device, nothing else', () => {
		const error = new TypeError('boom');
		error.stack = 'x'.repeat(STACK_MAX * 3);
		const e = describeCrash(error, CONTEXT);
		expect(e.message).toBe('TypeError: boom');
		expect(e.stack.length).toBe(STACK_MAX);
		expect(Object.keys(e).sort()).toEqual(
			['commit', 'count', 'message', 'screen', 'stack', 'time', 'userAgent'].sort()
		);
	});

	it('takes a thrown string or object, and a fallback for nothing', () => {
		expect(describeCrash('plain', CONTEXT).message).toBe('plain');
		expect(describeCrash({ code: 7 }, CONTEXT).message).toBe('{"code":7}');
		expect(describeCrash(undefined, CONTEXT, 'Unhandled rejection').message).toBe(
			'Unhandled rejection'
		);
	});
});

describe('deduplication', () => {
	it('folds the same message and top frame into one entry, counted and moved last', () => {
		let list: CrashEntry[] = [];
		list = addCrash(list, entry('A'));
		list = addCrash(list, entry('B'));
		list = addCrash(list, entry('A'));
		expect(list.map((e) => e.message)).toEqual(['Error: B', 'Error: A']);
		expect(list[1]!.count).toBe(2);
	});

	it('keeps the same message from a different place as its own entry', () => {
		const list = addCrash(
			[entry('A', 'f (http://x/a.js:1:2)')],
			entry('A', 'g (http://x/b.js:9:9)')
		);
		expect(list).toHaveLength(2);
		expect(crashKey(list[0]!)).not.toBe(crashKey(list[1]!));
	});
});

describe('the cap', () => {
	it(`keeps only the newest ${CRASH_CAP} distinct errors`, () => {
		const storage = fakeStorage();
		for (let i = 0; i < CRASH_CAP + 3; i++) recordCrash(storage, entry(`E${i}`));
		const kept = loadCrashes(storage);
		expect(kept).toHaveLength(CRASH_CAP);
		expect(kept[0]!.message).toBe('Error: E3');
		expect(kept[CRASH_CAP - 1]!.message).toBe(`Error: E${CRASH_CAP + 2}`);
	});

	it('reads junk or a blocked storage as empty, and clear empties it', () => {
		const storage = fakeStorage();
		storage.data.set(CRASH_KEY, '{not json');
		expect(loadCrashes(storage)).toEqual([]);
		expect(loadCrashes(null)).toEqual([]);
		const throwing = {
			getItem: () => {
				throw new Error('denied');
			},
			setItem: () => {
				throw new Error('denied');
			},
			removeItem: () => {
				throw new Error('denied');
			}
		};
		expect(recordCrash(throwing, entry('A'))).toHaveLength(1);
		expect(() => clearCrashes(throwing)).not.toThrow();
		recordCrash(storage, entry('A'));
		clearCrashes(storage);
		expect(loadCrashes(storage)).toEqual([]);
	});
});

describe('reportUrl', () => {
	it('opens a new bug on the repo with the entry in it', () => {
		const url = new URL(reportUrl(entry('A')));
		expect(url.origin + url.pathname).toBe('https://github.com/baldie/Robotech/issues/new');
		expect(url.searchParams.get('labels')).toBe('bug');
		expect(url.searchParams.get('title')).toBe('Crash: Error: A');
		const body = url.searchParams.get('body')!;
		for (const part of ['Error: A', 'abc1234', '390x844@3', 'iPhone', 'at f (http://x/a.js:1:2)'])
			expect(body).toContain(part);
	});

	it(`stays under ${URL_MAX} characters, cutting the stack first`, () => {
		const error = new Error('long');
		error.stack = Array.from(
			{ length: 200 },
			(_, i) => `    at frame${i} (http://x/bundle/main-abcdef.js:${i}:${i})`
		).join('\n');
		const big = describeCrash(error, CONTEXT);
		const url = reportUrl({ ...big, stack: error.stack });
		expect(url.length).toBeLessThanOrEqual(URL_MAX);
		const body = new URL(url).searchParams.get('body')!;
		expect(body).toContain('at frame0 ');
		expect(body).not.toContain('at frame199 ');
	});

	it('stays under the limit even with a huge message, user agent and one-line stack', () => {
		const huge: CrashEntry = {
			...entry('x'),
			message: '€'.repeat(5000),
			userAgent: 'é'.repeat(5000),
			stack: '%'.repeat(20000)
		};
		expect(reportUrl(huge).length).toBeLessThanOrEqual(URL_MAX);
		expect(reportUrl(huge, 0, 2000).length).toBeLessThanOrEqual(2000);
	});
});
