import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { decideBuild, isQuietHour, pacificHour, shouldBuild } from './quiet-hours.mjs';

// PST is UTC-8 (January), PDT is UTC-7 (July).
const PST = (hhmm: string) => new Date(`2026-01-15T${hhmm}:00-08:00`);
const PDT = (hhmm: string) => new Date(`2026-07-15T${hhmm}:00-07:00`);

describe('pacificHour', () => {
	it('reads the Pacific wall clock in both PST and PDT', () => {
		expect(pacificHour(new Date('2026-01-15T14:05:00Z'))).toBe(6); // 06:05 PST
		expect(pacificHour(new Date('2026-07-15T13:05:00Z'))).toBe(6); // 06:05 PDT
		expect(pacificHour(new Date('2026-07-15T14:05:00Z'))).toBe(7);
		expect(pacificHour(new Date('2026-01-15T13:05:00Z'))).toBe(5);
		expect(pacificHour(PST('00:30'))).toBe(0); // h23, never 24
	});
});

describe('isQuietHour', () => {
	it('is 22-23 and 0-5', () => {
		const quiet = Array.from({ length: 24 }, (_, h) => h).filter(isQuietHour);
		expect(quiet).toEqual([0, 1, 2, 3, 4, 5, 22, 23]);
	});
});

describe('shouldBuild', () => {
	for (const [zone, at] of [
		['PST', PST],
		['PDT', PDT]
	] as const) {
		it(`main builds at 21:59 and 06:00 ${zone}, skips at 22:00 and 05:59`, () => {
			expect(shouldBuild('main', at('21:59')).build).toBe(true);
			expect(shouldBuild('main', at('22:00')).build).toBe(false);
			expect(shouldBuild('main', at('05:59')).build).toBe(false);
			expect(shouldBuild('main', at('06:00')).build).toBe(true);
		});
	}

	it('a non-main ref never builds, at any hour', () => {
		for (const hhmm of ['03:00', '12:00', '21:59']) {
			expect(shouldBuild('issue-944', PST(hhmm)).build).toBe(false);
			expect(shouldBuild(undefined, PDT(hhmm)).build).toBe(false);
		}
	});

	it('says why it skipped', () => {
		expect(shouldBuild('main', PST('23:10')).reason).toMatch(/quiet hours \(23:xx Pacific\)/);
		expect(shouldBuild('feature', PST('12:00')).reason).toMatch(/feature is not main/);
	});
});

describe('the CLI Vercel runs', () => {
	it('exits 0 (skip) for a non-main ref under bare node', () => {
		const out = execFileSync(process.execPath, ['tools/release/quiet-hours.mjs'], {
			env: { PATH: process.env['PATH'] ?? '', VERCEL_GIT_COMMIT_REF: 'some-branch' },
			encoding: 'utf8'
		});
		expect(out).toMatch(/some-branch is not main/);
	});
});

describe('decideBuild, the Ignored Build Step (#1534)', () => {
	it('in the day main builds with no batching check: the catch-up batched before it asked', async () => {
		const noon = PDT('12:00');
		expect(await decideBuild({ ref: 'main', now: noon })).toEqual(shouldBuild('main', noon));
		expect((await decideBuild({ ref: 'main', now: noon })).build).toBe(true);
	});
	it('still skips quiet hours and non-main refs, a backstop for anything else that deploys', async () => {
		expect((await decideBuild({ ref: 'main', now: PST('23:30') })).build).toBe(false);
		expect((await decideBuild({ ref: 'feature', now: PDT('12:00') })).build).toBe(false);
	});
});
