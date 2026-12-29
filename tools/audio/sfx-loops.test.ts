import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BURNER_GAIN, BURNER_HEADROOM_DB } from '../../src/core/audio/engine';
import {
	blockAlignedFade,
	CODEC_BLOCK,
	GUARD_S,
	SFX_EXTENSIONS,
	SFX_FILM,
	SFX_LOOPS,
	SFX_ONESHOTS
} from './sfx-loops';
import { FILM_CLIPS } from '../../src/core/audio/film';
import { GLASS_SHATTER_NAMES } from '../../src/core/audio/city';
import { PILOT_DOWN_CLIPS, PILOT_DOWN_CLIP_NAMES } from '../../src/core/audio/pilotDown';
import { LOOP_POINTS as points, oggSeconds, SFX_DIR as dir } from './sfx.checks';

// The checks that read the wav masters (each loop's points, every one-shot's
// length, the catapult's hit, the city clips) are in sfx-loops.bake.test.ts:
// the masters live in Git LFS, which the edit loop never downloads (#814).

/*
 * The cheap guard on `npm run audio:sfx` (#102 review, #109): loops.json and
 * the four encoded files are committed, because ffmpeg is not in CI. These
 * catch a master or a recipe that changed without a re-encode.
 */
describe('committed engine loops', () => {
	it('has loop points for exactly the loops encode-sfx makes', () => {
		expect(Object.keys(points).sort()).toEqual(SFX_LOOPS.map((l) => l.name).sort());
	});

	it('encodes the afterburner with headroom the game gives back exactly (#117)', () => {
		const burner = SFX_LOOPS.find((l) => l.name === 'afterburner_loop')!;
		expect(burner.gainDb).toBe(-BURNER_HEADROOM_DB);
		expect(BURNER_HEADROOM_DB).toBeGreaterThanOrEqual(1);
		// The level the player hears: file gain times in-game gain, as before #117.
		expect(BURNER_GAIN * 10 ** (burner.gainDb! / 20)).toBeCloseTo(0.31, 6);
	});
});

describe("David's film clips (#310)", () => {
	for (const name of SFX_FILM) {
		describe(name, () => {
			it('ships its .ogg master and an AAC copy', () => {
				for (const ext of SFX_EXTENSIONS) {
					const file = join(dir, `${name}.${ext}`);
					expect(existsSync(file)).toBe(true);
					expect(statSync(file).size).toBeGreaterThan(1024);
				}
			});

			it('the .ogg is Ogg, as long as core/audio/film measured it', () => {
				const bytes = readFileSync(join(dir, `${name}.ogg`));
				expect(bytes.subarray(0, 4).toString('latin1')).toBe('OggS');
				expect(Math.abs(oggSeconds(bytes) - FILM_CLIPS[name].seconds)).toBeLessThan(GUARD_S);
			});

			it('the .m4a is an MP4 container', () => {
				const bytes = readFileSync(join(dir, `${name}.m4a`));
				expect(bytes.subarray(4, 8).toString('latin1')).toBe('ftyp');
			});
		});
	}
});

describe('film clips that are one-shots (#1584)', () => {
	// SFX_FILM leaves these out (they are encoded from a WAV), but the game still
	// reads FILM_CLIPS[name].seconds as a timer, and the auto-trim (#1187) can
	// shorten the shipped file after it was measured.
	const oneShotFilm = SFX_ONESHOTS.map((o) => o.name).filter((n) => n in FILM_CLIPS);
	it('finds some', () => {
		expect(oneShotFilm.length).toBeGreaterThan(0);
	});
	for (const name of oneShotFilm) {
		it(`${name}: FILM_CLIPS seconds match the shipped .ogg`, () => {
			const bytes = readFileSync(join(dir, `${name}.ogg`));
			expect(
				Math.abs(oggSeconds(bytes) - FILM_CLIPS[name as keyof typeof FILM_CLIPS].seconds)
			).toBeLessThan(0.02);
		});
	}
});

describe('blockAlignedFade', () => {
	it('leaves a loop of whole codec blocks, fading at least as long as asked', () => {
		for (const [frames, fade] of [
			[144_000, 14_400],
			[144_000, 12_000],
			[100_000, 1]
		] as const) {
			const got = blockAlignedFade(frames, fade);
			expect((frames - got) % CODEC_BLOCK).toBe(0);
			expect(got).toBeGreaterThanOrEqual(fade);
			expect(got - fade).toBeLessThan(CODEC_BLOCK);
		}
	});
});

describe("David's window shatters (#225)", () => {
	it.each(GLASS_SHATTER_NAMES)('%s ships in both codecs, as glassAudio globs them', (name) => {
		expect(SFX_ONESHOTS.find((s) => s.name === name)).toBeDefined();
		for (const ext of SFX_EXTENSIONS)
			expect(statSync(join(dir, `${name}.${ext}`)).size).toBeGreaterThan(1024);
	});
});

describe("David's Earth pilot-down takes (#3461)", () => {
	it.each(PILOT_DOWN_CLIP_NAMES)(
		'%s ships in both codecs and matches its measured length',
		(name) => {
			expect(SFX_ONESHOTS.find((s) => s.name === name)).toBeDefined();
			for (const ext of SFX_EXTENSIONS)
				expect(statSync(join(dir, `${name}.${ext}`)).size).toBeGreaterThan(1024);
			const ogg = readFileSync(join(dir, `${name}.ogg`));
			expect(ogg.subarray(0, 4).toString('latin1')).toBe('OggS');
			expect(Math.abs(oggSeconds(ogg) - PILOT_DOWN_CLIPS[name].seconds)).toBeLessThan(GUARD_S);
			const m4a = readFileSync(join(dir, `${name}.m4a`));
			expect(m4a.subarray(4, 8).toString('latin1')).toBe('ftyp');
		}
	);
});
