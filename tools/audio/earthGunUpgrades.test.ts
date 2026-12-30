import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RIDER_LASER_CLIP_NAMES, RIDER_LASER_CLIPS } from '../../src/core/audio/riderLaser';
import { lazySfxFiles } from '../../src/ui/lazySfxFiles';
import { SFX_EXTENSIONS, SFX_ONESHOTS } from './sfx-loops';
import { oggSeconds, SFX_DIR as dir } from './sfx.checks';

describe("David's Earth gun upgrade shots (#3469)", () => {
	it.each(RIDER_LASER_CLIP_NAMES)(
		'%s is registered as a one-shot, listed in lazySfxFiles, ships in both codecs and matches its measured length',
		(name) => {
			expect(SFX_ONESHOTS.find((s) => s.name === name)).toBeDefined();
			for (const ext of SFX_EXTENSIONS) {
				expect(statSync(join(dir, `${name}.${ext}`)).size).toBeGreaterThan(1024);
				expect(lazySfxFiles()[`${name}.${ext}`]).toBeDefined();
			}
			const ogg = readFileSync(join(dir, `${name}.ogg`));
			expect(ogg.subarray(0, 4).toString('latin1')).toBe('OggS');
			expect(Math.abs(oggSeconds(ogg) - RIDER_LASER_CLIPS[name].seconds)).toBeLessThan(0.02);
			const m4a = readFileSync(join(dir, `${name}.m4a`));
			expect(m4a.subarray(4, 8).toString('latin1')).toBe('ftyp');
		}
	);
});
