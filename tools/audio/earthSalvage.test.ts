import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	SALVAGE_LOOP_TAKES,
	SCRAP_CLIPS,
	SCRAP_ONESHOTS,
	type ScrapOneShotClip
} from '../../src/core/audio/scrap';
import { lazySfxFiles } from '../../src/ui/lazySfxFiles';
import { GUARD_S, SFX_EXTENSIONS, SFX_LOOPS, SFX_ONESHOTS } from './sfx-loops';
import { LOOP_POINTS, oggSeconds, SFX_DIR as dir } from './sfx.checks';

describe("David's Earth salvaging sounds (#3465)", () => {
	it.each(SALVAGE_LOOP_TAKES)(
		'%s is registered as a guarded loop, ships in both codecs and matches its loop points',
		(name) => {
			expect(SFX_LOOPS.find((l) => l.name === name)).toBeDefined();
			const pts = LOOP_POINTS[name];
			expect(pts).toBeDefined();
			expect(pts!.end - pts!.start).toBeCloseTo(SCRAP_CLIPS[name].seconds, 2);
			for (const ext of SFX_EXTENSIONS) {
				expect(statSync(join(dir, `${name}.${ext}`)).size).toBeGreaterThan(1024);
				expect(lazySfxFiles()[`${name}.${ext}`]).toBeDefined();
			}
			const ogg = readFileSync(join(dir, `${name}.ogg`));
			expect(ogg.subarray(0, 4).toString('latin1')).toBe('OggS');
			expect(Math.abs(oggSeconds(ogg) - (pts!.end + pts!.start))).toBeLessThan(GUARD_S);
			const m4a = readFileSync(join(dir, `${name}.m4a`));
			expect(m4a.subarray(4, 8).toString('latin1')).toBe('ftyp');
		}
	);

	it.each(Object.keys(SCRAP_ONESHOTS) as ScrapOneShotClip[])(
		'%s is registered as a one-shot, ships in both codecs and matches its measured length',
		(name) => {
			expect(SFX_ONESHOTS.find((s) => s.name === name)).toBeDefined();
			for (const ext of SFX_EXTENSIONS) {
				expect(statSync(join(dir, `${name}.${ext}`)).size).toBeGreaterThan(1024);
				expect(lazySfxFiles()[`${name}.${ext}`]).toBeDefined();
			}
			const ogg = readFileSync(join(dir, `${name}.ogg`));
			expect(ogg.subarray(0, 4).toString('latin1')).toBe('OggS');
			expect(Math.abs(oggSeconds(ogg) - SCRAP_ONESHOTS[name].seconds)).toBeLessThan(GUARD_S);
			const m4a = readFileSync(join(dir, `${name}.m4a`));
			expect(m4a.subarray(4, 8).toString('latin1')).toBe('ftyp');
		}
	);
});
