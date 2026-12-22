import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KIT_NAME, kitForced, kitShown, pickKitHud } from './kitMark';

const read = (f: string) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8');

describe('pickKitHud (#620)', () => {
	it('is on as standard; ?kithud=off is the kill switch', () => {
		expect(pickKitHud('')).toBe(true);
		expect(pickKitHud('?repair=on')).toBe(true);
		expect(pickKitHud('?kithud=nonsense')).toBe(true);
		expect(pickKitHud('?kithud=off')).toBe(false);
		expect(pickKitHud('?kithud= OFF ')).toBe(false);
	});
});

describe('kitForced', () => {
	it('is only for a capture: ?kitshow=1', () => {
		expect(kitForced('')).toBe(false);
		expect(kitForced('?kitshow=0')).toBe(false);
		expect(kitForced('?kitshow=1')).toBe(true);
	});
});

describe('kitShown', () => {
	it('shows while the pilot carries a kit, on foot or in the machine alike', () => {
		expect(kitShown(true)).toBe(true);
	});
	it('not before one is taken, nor once it is spent, nor without Repair', () => {
		expect(kitShown(false)).toBe(false);
		expect(kitShown(null)).toBe(false);
		expect(kitShown(undefined)).toBe(false);
	});
	it('not once the run is over (the MIA stamp)', () => {
		expect(kitShown(true, { ended: true })).toBe(false);
	});
	it('always for a capture, unless the run is over', () => {
		expect(kitShown(false, { forced: true })).toBe(true);
		expect(kitShown(true, { forced: true, ended: true })).toBe(false);
	});
});

describe('one row with the disc, outside the panel (#620)', () => {
	const html = read('../../../index.html');
	const css = read('../../style.css') + '\n' + read('../theme.css');

	it('stands in the carried row after the disc, never in the instruments’ panel', () => {
		const panel = html.slice(html.indexOf('<aside id="instruments"'), html.indexOf('</aside>'));
		expect(panel).not.toContain('id="kit"');
		const row = html.slice(html.indexOf('<div id="carried"'));
		expect(row.indexOf('id="disc"')).toBeGreaterThan(-1);
		expect(row.indexOf('id="kit"')).toBeGreaterThan(row.indexOf('id="disc"'));
	});
	it('reads "repair kit", the word the prompt uses too', () => {
		expect(KIT_NAME.toLowerCase()).toBe('repair kit');
		expect(html).toContain(`<span class="name">${KIT_NAME}</span>`);
		expect(html.toLowerCase()).not.toContain('toolkit');
	});
	it('is drawn: the box and its handle have their colours', () => {
		expect(css).toMatch(/#kit \.art \.box\s*\{[^}]*fill:/);
		expect(css).toMatch(/#kit \.art \.handle\s*\{[^}]*stroke:/);
	});
});
