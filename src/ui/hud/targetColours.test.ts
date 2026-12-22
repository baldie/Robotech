import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOE_LOOK } from '../../core/onfoot/loot';

// #1591: the edge dart is the radar's foe red, the lock box and brackets the
// HUD's --ui-phos, each read from the variable, never a copied hex.
const css = readFileSync(new URL('../theme.css', import.meta.url), 'utf8');
const token = (name: string) => new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1];
const rule = (sel: string) => {
	const i = css.indexOf(`${sel} {`);
	return css.slice(i, css.indexOf('\n}', i));
};

describe('target marker colours (#1591)', () => {
	it('--ui-foe is the radar foe colour', () => {
		expect(token('--ui-foe')?.toLowerCase()).toBe(FOE_LOOK.colour.toLowerCase());
	});
	it('the edge dart reads --ui-foe', () => {
		expect(rule('#target.arrow::after')).toContain('background-color: var(--ui-foe)');
	});
	it('the lock box and brackets read --ui-phos', () => {
		expect(rule('#target.box::after')).toContain('background-color: var(--ui-phos)');
		expect(rule('#target > i::after')).toContain('background-color: var(--ui-phos)');
	});
	it('no target mark keeps amber', () => {
		for (const sel of ['#target.box', '#target.arrow', '#target > i'])
			expect(rule(sel)).not.toContain('ffb43c');
	});
});
