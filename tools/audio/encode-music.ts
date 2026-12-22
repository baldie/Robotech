/**
 * `npx tsx tools/audio/encode-music.ts [song ...]` — encodes the songs in
 * assets/audio/music/ to the .ogg and .m4a pair the game ships, at
 * MUSIC_ENCODE (about 128 kb/s, David's C on #1221).
 *
 * Only from a lossless master (`<song>.wav` or `.flac` beside the shipped
 * files): a song without one keeps its shipped files untouched, because
 * re-encoding a shipped .ogg or .m4a would stack one lossy pass on another.
 * Today no song has a master, so this changes nothing until one arrives.
 *
 * Each file written is squeezed losslessly and its size reported.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MUSIC_ENCODE, encodings, musicMasterFor } from './encode-settings';
import { decode, ffmpeg, probe, squeeze } from './ffmpeg';

const dir = resolve(import.meta.dirname, '../../assets/audio/music');
const files = readdirSync(dir);
const songs = [
	...new Set(files.filter((f) => /\.(ogg|m4a)$/.test(f)).map((f) => f.replace(/\.[^.]+$/, '')))
];
const only = process.argv.slice(2);
const unknown = only.filter((s) => !songs.includes(s));
if (unknown.length) {
	console.error(`No such song: ${unknown.join(', ')}`);
	process.exit(1);
}

const problems: string[] = [];
for (const song of songs.filter((s) => only.length === 0 || only.includes(s))) {
	const master = musicMasterFor(song, files);
	if (!master) {
		console.log(`${song}: no lossless master (.wav or .flac), shipped files kept as they are`);
		continue;
	}
	const source = join(dir, master);
	const { rate, channels } = probe(source);
	for (const { ext, args } of encodings(MUSIC_ENCODE)) {
		const file = join(dir, `${song}.${ext}`);
		const was = statSync(file, { throwIfNoEntry: false })?.size ?? 0;
		ffmpeg(['-i', source, ...args, '-map_metadata', '-1', '-fflags', '+bitexact', file]);
		squeeze(file);
		const back = decode(file, rate, channels);
		let peak = 0;
		for (const channel of back.channels)
			for (const x of channel) peak = Math.max(peak, Math.abs(x));
		const now = statSync(file).size;
		console.log(
			`${song}.${ext}: from ${master}, ${(was / 1024).toFixed(1)} KB -> ${(now / 1024).toFixed(1)} KB, ` +
				`peak ${(20 * Math.log10(peak)).toFixed(2)} dBFS`
		);
		if (!(peak < 1)) problems.push(`${file} decodes past full scale`);
	}
}
if (problems.length) {
	console.error(problems.join('\n'));
	process.exit(1);
}
