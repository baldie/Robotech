import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PILOT_DOWN_CLIPS, PILOT_DOWN_CLIP_NAMES } from '../../src/core/audio/pilotDown';
import { lazySfxFiles } from '../../src/ui/lazySfxFiles';
import { GUARD_S, SFX_EXTENSIONS, SFX_ONESHOTS } from './sfx-loops';
import { oggSeconds, SFX_DIR as dir } from './sfx.checks';

describe("David's Earth pilot-down takes (#3461)", () => {
	it.each(PILOT_DOWN_CLIP_NAMES)(
		'%s is registered, ships in both codecs and matches its measured length',
		(name) => {
			expect(SFX_ONESHOTS.find((s) => s.name === name)).toBeDefined();
			for (const ext of SFX_EXTENSIONS) {
				expect(statSync(join(dir, `${name}.${ext}`)).size).toBeGreaterThan(1024);
				expect(lazySfxFiles()[`${name}.${ext}`]).toBeDefined();
			}
			const ogg = readFileSync(join(dir, `${name}.ogg`));
			expect(ogg.subarray(0, 4).toString('latin1')).toBe('OggS');
			expect(Math.abs(oggSeconds(ogg) - PILOT_DOWN_CLIPS[name].seconds)).toBeLessThan(GUARD_S);
			const m4a = readFileSync(join(dir, `${name}.m4a`));
			expect(m4a.subarray(4, 8).toString('latin1')).toBe('ftyp');
		}
	);
});
