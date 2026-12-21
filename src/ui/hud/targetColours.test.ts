import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOE_LOOK } from '../../core/onfoot/loot';

// #1591, #2306: the edge dart, the box and the brackets are the radar's foe red,
// and a held missile lock turns the box and brackets --ui-lock, each read from
// the variable, never a copied hex.
const css = readFileSync(new URL('../theme.css', import.meta.url), 'utf8');
const token = (name: string) => new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1];
const rule = (sel: string) => {
	const i = css.indexOf(`\n${sel} {`);
	return css.slice(i, css.indexOf('\n}', i));
};

describe('target marker colours (#1591)', () => {
	it('--ui-foe is the radar foe colour', () => {
		expect(token('--ui-foe')?.toLowerCase()).toBe(FOE_LOOK.colour.toLowerCase());
	});
	it('the edge dart reads --ui-foe', () => {
		expect(rule('#target.arrow::after')).toContain('background-color: var(--ui-foe)');
	});
	it('the box and brackets read --ui-foe', () => {
		expect(rule('#target.box::after')).toContain('background-color: var(--ui-foe)');
		expect(rule('#target > i::after')).toContain('background-color: var(--ui-foe)');
	});
	it('a held lock turns the box and brackets --ui-lock, distinct from foe red', () => {
		expect(token('--ui-lock')).toBeDefined();
		expect(token('--ui-lock')).not.toBe(token('--ui-foe'));
		const held = rule("body[data-lock='locked'] #target > i::after");
		expect(css).toContain("body[data-lock='locked'] #target.box::after,");
		expect(held).toContain('background-color: var(--ui-lock)');
	});
	it('no target mark keeps amber', () => {
		for (const sel of ['#target.box', '#target.arrow', '#target > i'])
			expect(rule(sel)).not.toContain('ffb43c');
	});
});
