import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REGIS_WORDS } from '../../src/core/earth/regisLines';
import { lazySfxFiles } from '../../src/ui/lazySfxFiles';
import { SFX_EXTENSIONS, SFX_ONESHOTS } from './sfx-loops';
import { oggSeconds, SFX_DIR as dir } from './sfx.checks';

describe("David's lines for the Regis (#3917)", () => {
	const files = lazySfxFiles();

	it('are all in, each with a moment that says it', () => {
		const masters = readdirSync(dir).filter((f) => /^regis_.*\.wav$/.test(f));
		expect(masters.sort()).toEqual(REGIS_WORDS.map((w) => `${w.clip}.wav`).sort());
		expect(masters).toHaveLength(71);
	});

	it.each(REGIS_WORDS.map((w) => [w.clip, w.ms] as const))(
		'%s ships in both codecs, for the audio check too, and is said as long as it lasts',
		(clip, ms) => {
			expect(SFX_ONESHOTS.find((s) => s.name === clip)).toBeDefined();
			for (const ext of SFX_EXTENSIONS) {
				expect(statSync(join(dir, `${clip}.${ext}`)).size).toBeGreaterThan(1024);
				expect(files[`${clip}.${ext}`]).toBeDefined();
			}
			expect(Math.abs(oggSeconds(readFileSync(join(dir, `${clip}.ogg`))) * 1000 - ms)).toBeLessThan(
				30
			);
		}
	);
});
