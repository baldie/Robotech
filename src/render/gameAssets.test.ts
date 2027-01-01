import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';
import { GAME_VARIANT, heroVariant, NEW_VERITECH_MODEL, transformVariant } from './gameAssets';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

/** #258: a low-power device loads the hero's light transformable form. */
describe('transformVariant', () => {
	it('picks battloid, or its lite form', () => {
		expect(transformVariant(false)).toBe('battloid');
		expect(transformVariant(true)).toBe('battloid-lite');
	});

	it('names only variants the pipeline wrote', () => {
		const manifest = JSON.parse(
			readFileSync(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8')
		) as { id: string; variant: string }[];
		for (const lite of [false, true]) {
			const variant = transformVariant(lite);
			expect(manifest.some((e) => e.id === 'vermillion' && e.variant === variant)).toBe(true);
			expect(manifest.some((e) => e.id === NEW_VERITECH_MODEL && e.variant === variant)).toBe(true);
		}
	});
});

describe('heroVariant (#4342)', () => {
	it('is always the new craft’s one file, which has no slice, and today’s slice where it keeps its form', () => {
		for (const lite of [false, true]) {
			for (const transforms of [false, true])
				expect(heroVariant(NEW_VERITECH_MODEL, transforms, lite)).toBe(transformVariant(lite));
			const todays = CRAFTS[PLAYER_CRAFT].model;
			expect(heroVariant(todays, true, lite)).toBe(transformVariant(lite));
			expect(heroVariant(todays, false, lite)).toBe(GAME_VARIANT);
		}
	});
});
