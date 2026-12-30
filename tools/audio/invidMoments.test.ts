import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INVID_MOMENT_CLIPS, type InvidMomentClip } from '../../src/core/audio/invidMoments';
import { lazySfxFiles } from '../../src/ui/lazySfxFiles';
import { GUARD_S, SFX_EXTENSIONS, SFX_LOOPS, SFX_ONESHOTS } from './sfx-loops';
import { LOOP_POINTS, oggSeconds, SFX_DIR as dir } from './sfx.checks';

describe("David's first six Invid sounds (#3956)", () => {
	it.each(Object.keys(INVID_MOMENT_CLIPS) as InvidMomentClip[])(
		'%s is registered, ships in both codecs and is as long as it was measured',
		(name) => {
			const points = LOOP_POINTS[name];
			const loops = name.endsWith('_loop');
			expect((loops ? SFX_LOOPS : SFX_ONESHOTS).some((s) => s.name === name)).toBe(true);
			expect(!!points).toBe(loops);
			for (const ext of SFX_EXTENSIONS) {
				expect(statSync(join(dir, `${name}.${ext}`)).size).toBeGreaterThan(1024);
				expect(lazySfxFiles()[`${name}.${ext}`]).toBeDefined();
			}
			const { seconds } = INVID_MOMENT_CLIPS[name];
			if (points) expect(points.end - points.start).toBeCloseTo(seconds, 2);
			const whole = seconds + (points ? 2 * points.start : 0);
			const ogg = readFileSync(join(dir, `${name}.ogg`));
			expect(Math.abs(oggSeconds(ogg) - whole)).toBeLessThan(GUARD_S);
		}
	);
});
