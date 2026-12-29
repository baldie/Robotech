import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import * as prettier from 'prettier';
import { describe, expect, it } from 'vitest';
import { oneShotFileSource, oneShotName, writeOneShotFile } from './add';
import { assembleOneShots, loadSfxEntries } from './sfxEntry';

describe('audio:add (#1187, #3721)', () => {
	it('names a download the way the sfx are named', () => {
		expect(oneShotName('C:/Users/x/Downloads/Laser Hit (v2).mp3')).toBe('laser_hit_v2');
		expect(oneShotName('ElevenLabs_2026-12-12T10_00_00_Swoosh.wav')).toBe(
			'elevenlabs_2026_12_12t10_00_00_swoosh'
		);
	});

	it('writes a formatted per-sound *.sfx.ts file, once, and loadSfxEntries picks it up', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'robotech-audio-add-'));
		try {
			const created = writeOneShotFile(dir, 'laser_hit', '2026-12-29');
			expect(created).toBe(join(dir, 'laser_hit.sfx.ts'));
			// Second call is a no-op so an existing description is never overwritten.
			expect(writeOneShotFile(dir, 'laser_hit', '2026-12-29')).toBeNull();

			const source = readFileSync(created!, 'utf8');
			expect(source).toBe(oneShotFileSource('laser_hit', '2026-12-29'));
			expect(source).toContain("{ name: 'laser_hit', master: 'laser_hit.wav' }");

			const options = await prettier.resolveConfig(resolve(import.meta.dirname, 'sfx-loops.ts'));
			expect(await prettier.check(source, { ...options, parser: 'typescript' })).toBe(true);

			const entries = await loadSfxEntries(dir);
			expect(assembleOneShots(entries)).toEqual([{ name: 'laser_hit', master: 'laser_hit.wav' }]);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
