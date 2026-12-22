import { describe, it } from 'vitest';
import { CONTACT, KINDS, LEGACY_CONTACT } from './contact';
import { checkPair, checkWall, pairsByBiome } from './contact.checks';

/** The contact step (#971 S3), every pair of kinds in every biome from all eight headings, facing four ways. */
describe('every pair in every biome, every heading (#971 S3)', () => {
	const headings = Array.from({ length: 8 }, (_, k) => (k / 8) * Math.PI * 2 + 0.05);
	for (const [name, t] of [
		['CONTACT', CONTACT],
		['LEGACY_CONTACT', LEGACY_CONTACT]
	] as const)
		it(`${name}: each meets each as its cell says`, () => {
			for (const { a, b, biome } of pairsByBiome())
				for (const heading of headings)
					for (const facing of [0, 0.8, 1.6, 2.9]) checkPair(t, a, b, biome, heading, facing);
		});

	it('every kind against a wall from every heading', () => {
		for (const k of KINDS) for (const heading of headings) checkWall(CONTACT, k, heading);
	});
});
