import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { introEnabled } from './core/intro/launch';
import { INTRO_MARKUP } from './ui/intro';

/**
 * `index.html` is the first paint: what a friend sees before ~330 KB of bundle
 * has run (#104). Asserted on its text, since the tests have no DOM.
 */
const bytes = readFileSync(new URL('../index.html', import.meta.url));
const html = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
/** Markup without layout: Prettier wraps index.html, not the template string. */
const squash = (s: string) =>
	s.replace(/\s+/g, ' ').replace(/> </g, '><').replace(/ >/g, '>').trim();

describe('index.html text', () => {
	it('is valid UTF-8 with no replacement characters (#104: "SDF-1�")', () => {
		expect(html).not.toContain('�');
		expect(html).toContain('Loading Veritech and SDF-1…');
	});

	it('declares its charset first thing in <head>', () => {
		const head = html.slice(html.indexOf('<head>'));
		expect(head).toMatch(/^<head>\s*<meta charset="utf-8" \/>/);
	});
});

describe('the first paint', () => {
	it('opens on the title, so the HUD is hidden before any script runs', () => {
		expect(html).toMatch(/<body data-intro="title">/);
	});

	it('ships the title screen itself, matching what intro.ts would build', () => {
		const section = /<section id="intro" aria-labelledby="intro-title">([\s\S]*?)<\/section>/.exec(
			html
		);
		expect(section).not.toBeNull();
		expect(squash(section![1]!)).toBe(squash(INTRO_MARKUP));
	});

	it('clears the title for ?intro=0 before the HUD is parsed', () => {
		const end = html.indexOf('</section>');
		const script = html.indexOf('<script>', end);
		expect(script).toBeGreaterThan(end);
		expect(html.slice(end, script).trim()).toBe('</section>');
		for (const hud of ['id="loading"', 'id="sight"', 'id="instruments"', '<nav'])
			expect(html.indexOf(hud)).toBeGreaterThan(script);
	});

	it('skips exactly when introEnabled() says to', () => {
		const code = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
		for (const search of [
			'',
			'?intro=1',
			'?roll=model',
			'?intro=0',
			'?stars=dense&intro=0',
			'?intro=off',
			'?intro=%20FALSE%20',
			'?intro=no'
		]) {
			const attrs = new Set(['data-intro']);
			let removed = false;
			const document = {
				body: { removeAttribute: (name: string) => attrs.delete(name) },
				getElementById: (id: string) => (id === 'intro' ? { remove: () => (removed = true) } : null)
			};
			new Function('location', 'document', code)({ search }, document);
			const skipped = !introEnabled(search);
			expect(attrs.has('data-intro'), search).toBe(!skipped);
			expect(removed, search).toBe(skipped);
		}
	});
});
