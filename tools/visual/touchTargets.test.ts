import { createServer } from 'node:http';
import { readFileSync, statSync, createReadStream } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser } from 'playwright';
import { launchChromium } from '../release/chromium.ts';
import { MIN_GAP, MIN_TARGET } from './touchLayout.ts';
import { MOMENTS, SCREENS, hudPage, touchTargetFaults } from './touchTargets.ts';

const ROOT = resolve(import.meta.dirname, '../..');

/** The page's html at `/`, and the repo's own files (the style sheets) for the rest. */
async function serve(html: string) {
	const server = createServer((req, res) => {
		const path = (req.url ?? '/').split('?')[0]!;
		if (path === '/') {
			res.setHeader('content-type', 'text/html; charset=utf-8');
			res.end(html);
			return;
		}
		const file = join(ROOT, normalize(path));
		if (!file.startsWith(ROOT) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
			res.statusCode = 404;
			res.end();
			return;
		}
		res.setHeader(
			'content-type',
			extname(file) === '.css' ? 'text/css' : 'application/octet-stream'
		);
		createReadStream(file).pipe(res);
	});
	await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
	const { port } = server.address() as { port: number };
	return {
		url: `http://127.0.0.1:${port}/`,
		close: () => new Promise<void>((ok) => server.close(() => ok()))
	};
}

// #4311: the phone's buttons stay big enough, apart and on screen in every
// place a player stands, on small and large phones, in both holds and turned.
describe(`phone buttons are at least ${MIN_TARGET}×${MIN_TARGET} px and ${MIN_GAP} px apart (#4311)`, () => {
	let browser: Browser;
	beforeAll(async () => {
		browser = await launchChromium();
	});
	afterAll(async () => {
		await browser?.close();
	});

	it('covers every place and every screen', () => {
		expect(MOMENTS.map((m) => m.name)).toEqual(
			expect.arrayContaining(['on foot', 'in a car', 'on the Cyclone', 'in the Cyclone armour'])
		);
		expect(SCREENS.some((s) => s.width < s.height && s.width <= 320)).toBe(true);
		expect(SCREENS.some((s) => s.width > s.height && s.height <= 320)).toBe(true);
		expect(hudPage(MOMENTS[0]!)).not.toContain('boot.ts');
		expect(readFileSync(resolve(ROOT, 'index.html'), 'utf8')).toContain('id="gas"');
	});

	it('shows no button too small, too close, overlapped or off the screen', async () => {
		const faults = await touchTargetFaults(browser, serve);
		expect(faults).toEqual([]);
	}, 120_000);
});
