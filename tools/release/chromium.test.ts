import { describe, expect, it } from 'vitest';
import { chooseChromiumPath, type ChromiumPathInput } from './chromium.ts';

const choose = (over: Partial<ChromiumPathInput>, files: string[] = []): string | undefined =>
	chooseChromiumPath({
		envPath: undefined,
		bundledExists: true,
		containerDirs: [],
		exists: (p) => files.includes(p),
		...over
	});

describe('chooseChromiumPath (#873)', () => {
	it("leaves the choice to Playwright when its own browser is installed (David's PC, CI)", () => {
		expect(choose({})).toBeUndefined();
		expect(
			choose({ containerDirs: ['chromium-1243'] }, [
				'/opt/pw-browsers/chromium-1243/chrome-linux/chrome'
			])
		).toBeUndefined();
	});

	it('uses CHROMIUM_PATH whenever it is set', () => {
		expect(choose({ envPath: '/usr/bin/chromium' })).toBe('/usr/bin/chromium');
		expect(choose({ envPath: '/usr/bin/chromium', bundledExists: false })).toBe(
			'/usr/bin/chromium'
		);
	});

	it("falls back to the newest container Chromium when Playwright's own is missing", () => {
		const files = [
			'/opt/pw-browsers/chromium-1200/chrome-linux/chrome',
			'/opt/pw-browsers/chromium-1243/chrome-linux/chrome',
			'/opt/pw-browsers/chromium_headless_shell-1300/chrome-linux/headless_shell'
		];
		const containerDirs = [
			'chromium-1200',
			'chromium_headless_shell-1300',
			'chromium-1243',
			'ffmpeg-1011'
		];
		expect(choose({ bundledExists: false, containerDirs }, files)).toBe(
			'/opt/pw-browsers/chromium-1243/chrome-linux/chrome'
		);
	});

	it('finds the newer chrome-linux64 layout and an unnumbered chromium folder', () => {
		expect(
			choose({ bundledExists: false, containerDirs: ['chromium-1255'] }, [
				'/opt/pw-browsers/chromium-1255/chrome-linux64/chrome'
			])
		).toBe('/opt/pw-browsers/chromium-1255/chrome-linux64/chrome');
		expect(
			choose({ bundledExists: false, containerDirs: ['chromium'] }, [
				'/opt/pw-browsers/chromium/chrome-linux/chrome'
			])
		).toBe('/opt/pw-browsers/chromium/chrome-linux/chrome');
	});

	it('behaves as today when there is nothing to fall back to', () => {
		expect(choose({ bundledExists: false })).toBeUndefined();
		expect(choose({ bundledExists: false, containerDirs: ['chromium-1243'] })).toBeUndefined();
	});
});
