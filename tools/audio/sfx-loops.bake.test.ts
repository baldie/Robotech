// The committed encodes against their wav masters (#102 review, #109, #168,
// #225). The masters are raw sources in Git LFS, so these run in the asset
// tier with the bakes, not in the edit loop (#814); sfx-loops.test.ts keeps
// the checks that need no master.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseWav, withGuards } from './loops';
import { CATAPULT_OFFSET } from '../../src/core/audio/catapult';
import { GUARD_S, SFX_EXTENSIONS, SFX_LOOPS, SFX_ONESHOTS } from './sfx-loops';
import { CITY_CLIPS, CITY_CLIP_NAMES } from '../../src/core/audio/city';
import { cutOneShot } from './trim';
import { LOOP_POINTS as points, oggSeconds, SFX_DIR as dir } from './sfx.checks';

describe('committed engine loops', () => {
	for (const loop of SFX_LOOPS) {
		describe(loop.name, () => {
			const master = parseWav(readFileSync(join(dir, loop.master)));
			const guarded = withGuards(loop.make(master), Math.round(GUARD_S * master.rate));
			const frames = guarded.pcm.channels[0]!.length;

			it('loops.json matches the guard arithmetic over the master', () => {
				expect(points[loop.name]).toEqual({
					start: guarded.start / master.rate,
					end: guarded.end / master.rate
				});
			});

			it.each(SFX_EXTENSIONS)('ships a non-empty .%s', (ext) => {
				const file = join(dir, `${loop.name}.${ext}`);
				expect(existsSync(file)).toBe(true);
				expect(statSync(file).size).toBeGreaterThan(1024);
			});

			it('the .ogg is Ogg, and as long as the guarded loop it was encoded from', () => {
				const bytes = readFileSync(join(dir, `${loop.name}.ogg`));
				expect(bytes.subarray(0, 4).toString('latin1')).toBe('OggS');
				// Encoder priming and padding move the length by milliseconds; a
				// stale encode of a different loop is off by far more than a guard.
				expect(Math.abs(oggSeconds(bytes) - frames / master.rate)).toBeLessThan(GUARD_S);
			});

			it('the .m4a is an MP4 container', () => {
				const bytes = readFileSync(join(dir, `${loop.name}.m4a`));
				expect(bytes.subarray(4, 8).toString('latin1')).toBe('ftyp');
			});
		});
	}
});

describe('committed one-shots (#168)', () => {
	for (const shot of SFX_ONESHOTS) {
		describe(shot.name, () => {
			const master = parseWav(readFileSync(join(dir, shot.master)));
			// A trimmed one-shot (#850, or its silence cut, #1187) ships only its
			// stretch of the master.
			const { from, to } = cutOneShot(master, shot);
			const seconds = to - from;

			it.each(SFX_EXTENSIONS)('ships a non-empty .%s', (ext) => {
				const file = join(dir, `${shot.name}.${ext}`);
				expect(existsSync(file)).toBe(true);
				expect(statSync(file).size).toBeGreaterThan(1024);
			});

			it('the .ogg is Ogg, and as long as its master (or its trim, #850 and #1187)', () => {
				const bytes = readFileSync(join(dir, `${shot.name}.ogg`));
				expect(bytes.subarray(0, 4).toString('latin1')).toBe('OggS');
				expect(Math.abs(oggSeconds(bytes) - seconds)).toBeLessThan(GUARD_S);
			});

			it('the .m4a is an MP4 container', () => {
				const bytes = readFileSync(join(dir, `${shot.name}.m4a`));
				expect(bytes.subarray(4, 8).toString('latin1')).toBe('ftyp');
			});
		});
	}

	it('starts the catapult just short of its hit, so the sound lands on the jolt', () => {
		const pcm = parseWav(readFileSync(join(dir, 'catapult.wav')));
		// The first sample within 20 dB of the recording's peak is the hit.
		let peak = 0;
		for (const channel of pcm.channels) for (const x of channel) peak = Math.max(peak, Math.abs(x));
		let hit = Infinity;
		for (const channel of pcm.channels) {
			const i = channel.findIndex((x) => Math.abs(x) > peak / 10);
			if (i >= 0) hit = Math.min(hit, i / pcm.rate);
		}
		expect(CATAPULT_OFFSET).toBeLessThan(hit);
		expect(hit - CATAPULT_OFFSET).toBeLessThan(0.02);
	});
});

describe("David's city destruction sounds (#225)", () => {
	for (const name of CITY_CLIP_NAMES) {
		it(`${name} is as long as core/audio/city measured it, and ships at most that`, () => {
			const master = parseWav(readFileSync(join(dir, `${name}.wav`)));
			expect(master.channels[0]!.length / master.rate).toBeCloseTo(CITY_CLIPS[name].seconds, 2);
			const shot = SFX_ONESHOTS.find((s) => s.name === name)!;
			expect(shot).toBeDefined();
			// The silence at its ends is cut (#1187), so the file ships shorter.
			const { from, to } = cutOneShot(master, shot);
			const shipped = oggSeconds(readFileSync(join(dir, `${name}.ogg`)));
			expect(Math.abs(shipped - (to - from))).toBeLessThan(GUARD_S);
			expect(shipped).toBeLessThan(CITY_CLIPS[name].seconds + GUARD_S);
		});
	}
});
