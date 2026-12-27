import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// #3253: a centred -webkit-text-stroke only stays behind the letter where paint-order is
// honoured for HTML text; elsewhere it eats the stems of the small touch-button labels.
const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8');

describe('touch button labels (#3253)', () => {
	it('outline the word with shadows, never a text stroke', () => {
		const rule = css.match(
			/:root:root\s+body\[data-prompts\]\s+:is\(#transform, #battloid, #fire, #missile, #hop, #crouch, #exit, #drop, #drive, #gas\) \{[^}]*font-family[^}]*\}/
		);
		expect(rule).not.toBeNull();
		expect(rule![0]).toContain('text-shadow: var(--ui-ink-ring)');
		expect(rule![0]).not.toContain('text-stroke');
	});
});
