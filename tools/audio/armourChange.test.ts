import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARMOUR_CHANGE_CLIPS, ARMOUR_CHANGE_CLIP_NAMES } from '../../src/core/audio/armourChange';
import { lazySfxFiles } from '../../src/ui/lazySfxFiles';
import { GUARD_S, SFX_EXTENSIONS, SFX_ONESHOTS } from './sfx-loops';
import { oggSeconds, SFX_DIR as dir } from './sfx.checks';

describe("David's Cyclone armour change sounds (#3447)", () => {
	it.each(ARMOUR_CHANGE_CLIP_NAMES)(
		'%s is registered, ships in both codecs and matches its measured length',
		(name) => {
			expect(SFX_ONESHOTS.find((s) => s.name === name)).toBeDefined();
			for (const ext of SFX_EXTENSIONS) {
				expect(statSync(join(dir, `${name}.${ext}`)).size).toBeGreaterThan(1024);
				expect(lazySfxFiles()[`${name}.${ext}`]).toBeDefined();
			}
			const ogg = readFileSync(join(dir, `${name}.ogg`));
			expect(ogg.subarray(0, 4).toString('latin1')).toBe('OggS');
			expect(Math.abs(oggSeconds(ogg) - ARMOUR_CHANGE_CLIPS[name].seconds)).toBeLessThan(GUARD_S);
			const m4a = readFileSync(join(dir, `${name}.m4a`));
			expect(m4a.subarray(4, 8).toString('latin1')).toBe('ftyp');
		}
	);
});
