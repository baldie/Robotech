// The lossless squeeze (#1187). It needs ffmpeg, which CI does not have (the
// encoded files are committed for that reason), so it runs where ffmpeg does:
// on the machine that runs `npm run audio:sfx` or `audio:add`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { wavFloat32 } from './loops';
import { seeded } from '../../src/core/breach/random';
import { decodedHash, ffmpeg, hasFfmpeg, probe, squeeze } from './ffmpeg';

const RATE = 48_000;

describe.skipIf(!hasFfmpeg())('squeeze (#1187)', () => {
	const work = mkdtempSync(join(tmpdir(), 'robotech-squeeze-'));
	afterAll(() => rmSync(work, { recursive: true, force: true }));
	const wav = join(work, 'tone.wav');
	const x = Float32Array.from(
		{ length: RATE / 2 },
		(_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / RATE)
	);
	writeFileSync(wav, wavFloat32({ rate: RATE, channels: [x, x.slice()] }));

	const tags = (file: string) =>
		execFileSync('ffprobe', [
			'-v',
			'error',
			'-show_entries',
			'format_tags:stream_tags',
			'-of',
			'json',
			file
		])
			.toString()
			.includes('a long title nobody downloads');

	it.each([
		['ogg', ['-c:a', 'libvorbis', '-q:a', '5']],
		['m4a', ['-c:a', 'aac', '-b:a', '160k']]
	])('strips the .%s container and changes no decoded sample', (ext, args) => {
		const file = join(work, `tone.${ext}`);
		ffmpeg(['-i', wav, ...args, '-metadata', 'title=a long title nobody downloads', file]);
		const hash = decodedHash(file);
		const size = statSync(file).size;
		expect(tags(file)).toBe(true);
		const saved = squeeze(file);
		expect(decodedHash(file)).toBe(hash);
		expect(statSync(file).size).toBe(size - saved);
		if (saved > 0) expect(tags(file)).toBe(false);
	});

	it('never leaves a short .ogg saying it is a day long (#3454)', () => {
		// About this long at q2, the whole sound is one page, whose end the remux gets wrong.
		const noise = join(work, 'noise.wav');
		const rnd = seeded(3454);
		const hiss = () => Float32Array.from({ length: 0.83 * RATE }, () => 0.3 * (rnd() * 2 - 1));
		writeFileSync(noise, wavFloat32({ rate: RATE, channels: [hiss(), hiss()] }));
		const file = join(work, 'noise.ogg');
		ffmpeg(['-i', noise, '-c:a', 'libvorbis', '-q:a', '2', '-fflags', '+bitexact', file]);
		squeeze(file);
		expect(probe(file).seconds).toBeCloseTo(0.83, 2);
	});

	it('leaves an already lean file as it was', () => {
		const file = join(work, 'lean.m4a');
		ffmpeg([
			'-i',
			wav,
			'-c:a',
			'aac',
			'-b:a',
			'160k',
			'-movflags',
			'+faststart',
			'-map_metadata',
			'-1',
			'-fflags',
			'+bitexact',
			file
		]);
		const size = statSync(file).size;
		expect(squeeze(file)).toBe(0);
		expect(statSync(file).size).toBe(size);
	});
});
