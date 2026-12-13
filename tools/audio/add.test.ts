import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as prettier from 'prettier';
import { describe, expect, it } from 'vitest';
import { ADD_MARKER, oneShotName, registerOneShot } from './add';

const table = readFileSync(resolve(import.meta.dirname, 'sfx-loops.ts'), 'utf8');

describe('audio:add (#1187)', () => {
	it('names a download the way the sfx are named', () => {
		expect(oneShotName('C:/Users/x/Downloads/Laser Hit (v2).mp3')).toBe('laser_hit_v2');
		expect(oneShotName('ElevenLabs_2026-12-12T10_00_00_Swoosh.wav')).toBe(
			'elevenlabs_2026_12_12t10_00_00_swoosh'
		);
	});

	it('keeps its marker in sfx-loops.ts, inside SFX_ONESHOTS', () => {
		const at = table.indexOf(ADD_MARKER);
		expect(at).toBeGreaterThan(table.indexOf('export const SFX_ONESHOTS'));
		expect(table.slice(at).trimStart().slice(ADD_MARKER.length).trimStart().startsWith('];')).toBe(
			true
		);
	});

	it('registers a one-shot as formatted source, once', async () => {
		const added = registerOneShot(table, 'laser_hit', '2026-12-13');
		expect(added).toContain("{ name: 'laser_hit', master: 'laser_hit.wav' }");
		expect(registerOneShot(added, 'laser_hit', '2026-12-13')).toBe(added);
		const options = await prettier.resolveConfig(resolve(import.meta.dirname, 'sfx-loops.ts'));
		expect(await prettier.check(added, { ...options, parser: 'typescript' })).toBe(true);
		// And a second one after it.
		const twice = registerOneShot(added, 'laser_miss', '2026-12-13');
		expect(await prettier.check(twice, { ...options, parser: 'typescript' })).toBe(true);
	});
});
