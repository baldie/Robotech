import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../core/experiments';
import { pickHeroLite, transformVariant } from './gameAssets';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

/** #258: a low-power device loads the hero's light transformable form. */
describe('transformVariant', () => {
	it('picks guardian or battloid, and their lite forms', () => {
		expect(transformVariant(false, false)).toBe('guardian');
		expect(transformVariant(true, false)).toBe('battloid');
		expect(transformVariant(false, true)).toBe('guardian-lite');
		expect(transformVariant(true, true)).toBe('battloid-lite');
	});

	it('names only variants the pipeline wrote', () => {
		const manifest = JSON.parse(
			readFileSync(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8')
		) as { id: string; variant: string }[];
		for (const battloid of [false, true]) {
			for (const lite of [false, true]) {
				const variant = transformVariant(battloid, lite);
				expect(manifest.some((e) => e.id === 'vermillion' && e.variant === variant)).toBe(true);
			}
		}
	});
});

describe('pickHeroLite', () => {
	it('follows the device by default', () => {
		expect(pickHeroLite('', true)).toBe(true);
		expect(pickHeroLite('', false)).toBe(false);
	});

	it('is forced on by its Experimental switch on any device', () => {
		expect(pickHeroLite('?herolite=on', false)).toBe(true);
		expect(EXPERIMENTS.some((e) => e.param === 'herolite')).toBe(true);
	});

	it('is refused by ?herolite=off, the debug kill switch', () => {
		expect(pickHeroLite('?herolite=off', true)).toBe(false);
	});
});
