import { describe, expect, it } from 'vitest';
import { afterCiFast, readCiFast, readVitest } from './ci-retry';

// Vitest 4's report, as ci:fast prints it (indented five spaces under its FAIL line).
const indent = (s: string) => s.replace(/^/gm, '     ');

const timeoutBlock = (file: string, test: string, what = 'Test') => `
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  ${file} > ${test}
Error: ${what} timed out in 30000ms.
If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".
 ❯ ${file}:12:2
     11|
     12| \tit('finds the game', () => {
       |  ^

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯
`;

const assertionBlock = (file: string) => `
 FAIL  ${file} > haze > fades with range
AssertionError: expected 1 to be 2 // Object.is equality

- Expected
+ Received

- 2
+ 1

 ❯ ${file}:40:15
`;

function ciFast(vitest: string, failed: string[] = ['tests (no bakes or sweeps)']): string {
	const ok = [
		'typecheck (game)',
		'typecheck (tools)',
		'prettier',
		'eslint',
		'tests (no bakes or sweeps)'
	]
		.filter((t) => !failed.includes(t))
		.map((t) => `ok   ${t} (3.1s)`);
	const bad = failed.map(
		(t) => `FAIL ${t} (41.0s)\n${indent(t.startsWith('tests') ? vitest : 'x.ts: error')}\n`
	);
	return [...ok, ...bad, `ci:fast: ${failed.length} of 5 failed (41.2s)`].join('\n');
}

const SCOPE = 'tools/ci/scope.test.ts';
const HAZE = 'src/render/sky/haze.test.ts';

describe('readCiFast (#1356: which failures are only timeouts)', () => {
	it('reads timed-out test files, once each, sorted', () => {
		const out = ciFast(
			timeoutBlock(SCOPE, 'repoScope > finds the game') +
				timeoutBlock(HAZE, 'haze > x') +
				timeoutBlock(SCOPE, 'repoScope > counts a .bake test')
		);
		expect(readCiFast(out)).toEqual({ kind: 'timeouts', files: [HAZE, SCOPE] });
	});

	it('counts a hook timeout, reported against the whole file, as a timeout', () => {
		const block = ` FAIL  ${SCOPE} [ ${SCOPE} ]\nError: Hook timed out in 10000ms.\n`;
		expect(readCiFast(ciFast(block))).toEqual({ kind: 'timeouts', files: [SCOPE] });
	});

	it('reads tests Vitest lists together under one shared error', () => {
		const block = ` FAIL  ${SCOPE} > a\n FAIL  ${HAZE} > b\nError: Test timed out in 30000ms.\n`;
		expect(readCiFast(ciFast(block))).toEqual({ kind: 'timeouts', files: [HAZE, SCOPE] });
	});

	it('reads through colour codes', () => {
		const out = ciFast(timeoutBlock(SCOPE, 'x')).replace(
			/FAIL/g,
			'\x1b[41m\x1b[1mFAIL\x1b[22m\x1b[49m'
		);
		expect(readCiFast(out)).toEqual({ kind: 'timeouts', files: [SCOPE] });
	});

	it('is not only timeouts when any test failed an assertion', () => {
		const r = readCiFast(ciFast(timeoutBlock(SCOPE, 'x') + assertionBlock(HAZE)));
		expect(r).toEqual({ kind: 'other', reason: expect.stringContaining(HAZE) });
	});

	it('is not only timeouts when another stage failed too', () => {
		const r = readCiFast(
			ciFast(timeoutBlock(SCOPE, 'x'), ['eslint', 'tests (no bakes or sweeps)'])
		);
		expect(r).toEqual({ kind: 'other', reason: 'eslint failed' });
	});

	it('stops on an unhandled error, or output it cannot read', () => {
		const unhandled = timeoutBlock(SCOPE, 'x') + '\n⎯⎯⎯ Unhandled Errors ⎯⎯⎯\nError: boom\n';
		expect(readCiFast(ciFast(unhandled)).kind).toBe('other');
		expect(readCiFast(ciFast('Error: worker exited')).kind).toBe('other');
		expect(readCiFast('npm ERR! missing script: ci:fast').kind).toBe('other');
	});
});

describe('afterCiFast (#1356: retry the timed-out files alone)', () => {
	it('counts the run green when each timed-out file passes alone, and names them', () => {
		const ran: string[] = [];
		const out = ciFast(timeoutBlock(SCOPE, 'x') + timeoutBlock(HAZE, 'y'));
		const v = afterCiFast(out, (file) => {
			ran.push(file);
			return { status: 0, output: ' Test Files  1 passed (1)' };
		});
		expect(v).toEqual({ ok: true, retried: [HAZE, SCOPE] });
		expect(ran).toEqual([HAZE, SCOPE]);
	});

	it('still stops when a file times out again alone', () => {
		const v = afterCiFast(ciFast(timeoutBlock(SCOPE, 'x')), () => ({
			status: 1,
			output: timeoutBlock(SCOPE, 'x')
		}));
		expect(v).toEqual({ ok: false, reason: `${SCOPE} timed out again when run alone` });
	});

	it('still stops when a file fails an assertion alone', () => {
		const v = afterCiFast(ciFast(timeoutBlock(HAZE, 'x')), () => ({
			status: 1,
			output: assertionBlock(HAZE)
		}));
		expect(v).toMatchObject({ ok: false, reason: expect.stringContaining(`${HAZE} failed`) });
	});

	it('still stops on an assertion failure, and retries nothing', () => {
		let calls = 0;
		const v = afterCiFast(ciFast(assertionBlock(HAZE)), () => {
			calls++;
			return { status: 0, output: '' };
		});
		expect(v.ok).toBe(false);
		expect(calls).toBe(0);
	});
});

describe('readVitest', () => {
	it('reads a bare Vitest report (a retry run, not indented)', () => {
		expect(readVitest(timeoutBlock(SCOPE, 'x'))).toEqual({ kind: 'timeouts', files: [SCOPE] });
	});
});
