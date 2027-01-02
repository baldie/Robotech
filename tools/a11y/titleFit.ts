// The title on short and narrow screens (#4495): with more servers listed than fit, the
// campaign and "Start a new server" are whole on screen, and a press on the middle of
// either lands on it. One page, resized: each size is a layout, not a load.
import type { Browser } from 'playwright';
import { answerRelay } from '../release/relay.ts';

const SIZES = [
	[320, 568],
	[360, 560],
	[375, 553],
	[375, 667],
	[412, 839],
	[667, 375],
	[844, 390],
	[1024, 540],
	[1366, 600],
	[1280, 720],
	[1920, 1080]
] as const;

/** Which of the title's primary buttons are off the screen or under something, in words. */
const COVERED = `['#campaign', '#mp-new', '#title-scores-btn'].flatMap((id) => {
	const button = document.querySelector(id);
	const { left, top, right, bottom } = button.getBoundingClientRect();
	if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) return [id + ' is off the screen'];
	return [top + 3, (top + bottom) / 2, bottom - 3]
		.map((y) => document.elementFromPoint((left + right) / 2, y))
		.filter((over) => !button.contains(over))
		.slice(0, 1)
		.map((over) => id + ' is under ' + (over?.className || over?.tagName));
})`;

export async function titleFaults(browser: Browser, url: string): Promise<string[]> {
	const context = await browser.newContext({ hasTouch: true });
	try {
		const page = await context.newPage();
		await answerRelay(page, 'many');
		await page.goto(url, { waitUntil: 'load' });
		await page.waitForSelector('.mp-row-list button', { timeout: 90_000 });
		const faults: string[] = [];
		for (const [width, height] of SIZES) {
			await page.setViewportSize({ width, height });
			const found = (await page.evaluate(COVERED)) as string[];
			faults.push(...found.map((f) => `title at ${width}x${height}: ${f}`));
		}
		return faults;
	} finally {
		await context.close();
	}
}
