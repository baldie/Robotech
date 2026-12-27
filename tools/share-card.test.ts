import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

/**
 * What a chat app shows for a shared link (#3390). It reads the served HTML
 * and runs no scripts, so this reads index.html as text; Vite copies
 * `public/` into the build as it is, so a file there is at the site's root.
 */
const repo = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(repo, 'index.html'), 'utf-8');
const metas = [...html.matchAll(/<meta\s([^>]*?)\/?>/g)].map((m) => m[1]!);
/** Every value the page gives a tag, by its `property` or `name`. */
const values = (key: string) =>
	metas
		.filter((m) => new RegExp(`(?:property|name)="${key}"`).test(m))
		.map((m) => /content="([^"]*)"/.exec(m)?.[1]);

/** The live site, as the canonical link has it. */
const SITE = /<link rel="canonical" href="([^"]+)"/.exec(html)![1]!;
/** WhatsApp is reported to skip pictures larger than this. */
const MOST_BYTES = 300_000;

describe('the card a shared link shows (#3390)', () => {
	it('names one picture by its whole address on the live site', () => {
		const [image, ...more] = values('og:image');
		expect(more).toEqual([]);
		expect(image).toMatch(/^https:\/\//);
		expect(new URL(image!).origin).toBe(new URL(SITE).origin);
		expect(values('twitter:card')).toEqual(['summary_large_image']);
		expect(values('og:image:alt')[0]).toBeTruthy();
	});

	it('has that picture in the build, at the size and type it says, and small', async () => {
		const file = resolve(repo, `public${new URL(values('og:image')[0]!).pathname}`);
		expect(existsSync(file), file).toBe(true);
		const { width, height, format } = await sharp(file).metadata();
		expect([width, height]).toEqual([1200, 630]);
		expect(values('og:image:width')).toEqual([String(width)]);
		expect(values('og:image:height')).toEqual([String(height)]);
		expect(values('og:image:type')).toEqual([`image/${format}`]);
		expect(statSync(file).size).toBeLessThan(MOST_BYTES);
	});

	it('says what you do in it, the same in both descriptions', () => {
		const [said] = values('og:description');
		expect(said).toMatch(/transforming fighter/);
		expect(values('description')).toEqual([said]);
		expect(values('og:title')).toEqual(['Robocross: City Adrift']);
	});

	it('has no og:url, which would drop the world from a shared invite', () => {
		expect(values('og:url')).toEqual([]);
	});

	it('is for link previews only: the page never loads the picture', () => {
		const name = new URL(values('og:image')[0]!).pathname.slice(1);
		expect(html.split(name)).toHaveLength(2);
	});
});
