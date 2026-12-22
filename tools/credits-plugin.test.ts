import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { CREDITS_SOURCE, credits } from './credits-plugin';

type Handler = (
	req: { url?: string },
	res: { setHeader: (k: string, v: string) => void; end: (body: Buffer) => void },
	next: () => void
) => void;

/** Runs the plugin's dev hook against fakes, so no server has to start. */
function devRequest(url: string) {
	let handler: Handler | undefined;
	const plugin = credits();
	const configureServer = plugin.configureServer as (server: unknown) => void;
	configureServer({ middlewares: { use: (h: Handler) => (handler = h) } });

	const headers: Record<string, string> = {};
	let body: Buffer | undefined;
	let passedThrough = false;
	handler!(
		{ url },
		{
			setHeader: (k, v) => (headers[k.toLowerCase()] = v),
			end: (b) => (body = b)
		},
		() => (passedThrough = true)
	);
	return { headers, body, passedThrough };
}

describe('credits plugin, dev path', () => {
	it('serves CREDITS.md byte-for-byte as text/plain at /credits.txt', () => {
		const { headers, body, passedThrough } = devRequest('/credits.txt');
		expect(passedThrough).toBe(false);
		expect(headers['content-type']).toMatch(/^text\/plain/);
		expect(body?.equals(readFileSync(CREDITS_SOURCE))).toBe(true);
	});

	it('ignores a query string, and leaves every other URL alone', () => {
		expect(devRequest('/credits.txt?v=1').passedThrough).toBe(false);
		expect(devRequest('/index.html').passedThrough).toBe(true);
	});

	it('reads the file beside the config, not from the working directory', () => {
		expect(CREDITS_SOURCE.pathname.endsWith('/CREDITS.md')).toBe(true);
		expect(readFileSync(CREDITS_SOURCE).length).toBeGreaterThan(0);
	});
});
