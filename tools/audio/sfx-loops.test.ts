import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseWav, withGuards } from './loops';
import { BURNER_GAIN, BURNER_HEADROOM_DB } from '../../src/core/audio/engine';
import { CATAPULT_OFFSET } from '../../src/core/audio/catapult';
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
import { CITY_CLIPS, CITY_CLIP_NAMES, GLASS_SHATTER_NAMES } from '../../src/core/audio/city';

const dir = resolve(import.meta.dirname, '../../assets/audio/sfx');
const points = JSON.parse(readFileSync(join(dir, 'loops.json'), 'utf8')) as Record<
	string,
	{ start: number; end: number }
>;

/**
 * Length in seconds of an Ogg Vorbis file, from its last page's granule
 * position over the identification header's rate: no decoder needed.
 */
function oggSeconds(bytes: Buffer): number {
	const id = bytes.indexOf('\x01vorbis', 0, 'latin1');
	const rate = bytes.readUInt32LE(id + 12);
	const last = bytes.lastIndexOf('OggS', bytes.length, 'latin1');
	return Number(bytes.readBigInt64LE(last + 6)) / rate;
}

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
			const seconds = master.channels[0]!.length / master.rate;

			it.each(SFX_EXTENSIONS)('ships a non-empty .%s', (ext) => {
				const file = join(dir, `${shot.name}.${ext}`);
				expect(existsSync(file)).toBe(true);
				expect(statSync(file).size).toBeGreaterThan(1024);
			});

			it('the .ogg is Ogg, and as long as its master', () => {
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

describe("David's city destruction sounds (#225)", () => {
	for (const name of CITY_CLIP_NAMES) {
		it(`${name} ships as encoded, as long as core/audio/city measured it`, () => {
			const master = parseWav(readFileSync(join(dir, `${name}.wav`)));
			expect(master.channels[0]!.length / master.rate).toBeCloseTo(CITY_CLIPS[name].seconds, 2);
			expect(SFX_ONESHOTS.find((s) => s.name === name)).toBeDefined();
			expect(
				Math.abs(oggSeconds(readFileSync(join(dir, `${name}.ogg`))) - CITY_CLIPS[name].seconds)
			).toBeLessThan(GUARD_S);
		});
	}
});

describe("David's window shatters (#225)", () => {
	it.each(GLASS_SHATTER_NAMES)('%s ships in both codecs, as glassAudio globs them', (name) => {
		expect(SFX_ONESHOTS.find((s) => s.name === name)).toBeDefined();
		for (const ext of SFX_EXTENSIONS)
			expect(statSync(join(dir, `${name}.${ext}`)).size).toBeGreaterThan(1024);
	});
});
