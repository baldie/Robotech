// The frozen table (#3512): it is whole, nothing passes for it, and it chooses as it did.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REFERENCE } from '../../../src/core/earth/instincts';
import { flips } from './earth';
import { choicesOf, frozen } from './frozen';

const read = (file: string) => readFileSync(new URL(`./frozen/${file}`, import.meta.url), 'utf8');

describe('the first frozen table', () => {
	it('is the one that was frozen', () => {
		const { artifact, learned, table } = frozen();
		expect({ artifact, learned, id: table.id }).toMatchInlineSnapshot(`
			{
			  "artifact": "29544dc3600b117efd4bebc361352d4f07d9e9eeb1a94bf6587f402606dcac50",
			  "id": "reference",
			  "learned": false,
			}
		`);
		// Weights nobody found are never called learned.
		if (!learned) expect(table).toEqual(REFERENCE);
	});

	it('is refused with any of its files changed', () => {
		const files = Object.keys(JSON.parse(read('first.manifest.json')).files);
		expect(files.length).toBeGreaterThan(2);
		for (const f of files)
			expect(() => frozen('first', (o) => read(o) + (o === f ? ' ' : ''))).toThrow(f);
		expect(frozen('first', (o) => read(o).replaceAll('\n', '\r\n'))).toEqual(frozen());
	});

	it('settles each choice it was put to as it did there', () => {
		const choices = choicesOf();
		expect(choices.length).toBeGreaterThan(50);
		expect(flips(choices, frozen().table.weights, true)).toBe(0);
		// And they are choices: with no weight at all, many go another way.
		const none = { contact: 0, protoculture: 0, evidence: 0, tending: 0, crowd: 0, alignment: 0 };
		expect(flips(choices, none, true)).toBeGreaterThan(5);
	});
});
