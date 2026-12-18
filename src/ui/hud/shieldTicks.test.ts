import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// #2011: with the hull in the shield's row (#1823), a full shield was five
// blue outlines and an empty one five ghost outlines, so David read a full
// shield as empty ("the shield ticks are empty") and filed it as no refill.
// A lit shield tick is filled in the shield's blue, as a lit hull tick is
// filled phosphor; a drained one is hollow, a ghost outline.
const css = readFileSync(new URL('../theme.css', import.meta.url), 'utf8');
const rule = (sel: string) => {
	const i = css.indexOf(`${sel} {`);
	expect(i, `no rule for ${sel}`).toBeGreaterThanOrEqual(0);
	return css.slice(i, css.indexOf('\n}', i));
};
const SHIELD = '#meters .meter[data-hull] > .ticks:not(.hull) .tick';

describe("the shield's ticks beside the hull's read full when full (#2011)", () => {
	it('a lit shield tick is filled in the shield blue', () => {
		expect(rule(`${SHIELD}.on`)).toMatch(/background:\s*var\(--ui-shield\)/);
	});
	it('a drained shield tick is hollow: no fill, a ghost outline', () => {
		const empty = rule(SHIELD);
		expect(empty).toMatch(/background:\s*transparent/);
		expect(empty).toContain('var(--ui-ghost)');
	});
	it('the hull keeps its solid phosphor ticks', () => {
		expect(rule('#meters .meter[data-hull] > .ticks.hull .tick.on')).toMatch(
			/background:\s*var\(--ui-phos\)/
		);
	});
});
