/**
 * The ffmpeg calls the audio tools share (#1187): run it, decode a file the
 * way a browser would, and squeeze a shipped file's container losslessly.
 * ffmpeg and ffprobe must be on PATH (`winget install Gyan.FFmpeg`); CI has
 * neither, which is why the encoded files are committed.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, renameSync, rmSync, statSync } from 'node:fs';
import type { Pcm } from './loops';

export function ffmpeg(args: readonly string[]): Buffer {
	return execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
		maxBuffer: 1 << 28
	});
}

/** Whether ffmpeg and ffprobe run here. */
export function hasFfmpeg(): boolean {
	try {
		execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
		execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
}

/** Decodes `file` the way a browser would (priming trimmed when the container says so). */
export function decode(file: string, rate: number, count: number): Pcm {
	const raw = ffmpeg(['-i', file, '-f', 'f32le', '-ar', String(rate), '-ac', String(count), '-']);
	const all = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
	const n = all.length / count;
	const channels = Array.from({ length: count }, (_, c) =>
		Float32Array.from({ length: n }, (_, i) => all[i * count + c]!)
	);
	return { rate, channels };
}

/** `file`'s first audio stream: rate, channels and duration in seconds. */
export function probe(file: string): { rate: number; channels: number; seconds: number } {
	const out = execFileSync('ffprobe', [
		'-v',
		'error',
		'-select_streams',
		'a:0',
		'-show_entries',
		'stream=sample_rate,channels:format=duration',
		'-of',
		'default=nw=1',
		file
	]).toString();
	const field = (key: string) => Number(new RegExp(`^${key}=(.*)$`, 'm').exec(out)?.[1]);
	return { rate: field('sample_rate'), channels: field('channels'), seconds: field('duration') };
}

/** A hash of every decoded sample of `file`, at its own rate and channel count. */
export function decodedHash(file: string): string {
	return createHash('sha256')
		.update(ffmpeg(['-i', file, '-map', '0:a', '-f', 'f32le', '-']))
		.digest('hex');
}

/**
 * Remuxes `file` in place with no re-encode (#1187): metadata and cover art
 * stripped, `+faststart` for MP4, not one audio packet changed. Kept only if
 * smaller and only if it decodes to exactly the same samples: an Ogg remux
 * can drop the end trim its last page's granule carries, so the decode runs
 * a few samples long, and that file is left as it was. So is one whose length
 * the remux gets wrong (#3454): an Ogg of a single audio page can come out
 * saying it is a day long, every sample the same. Returns the bytes saved (0
 * when left).
 */
export function squeeze(file: string): number {
	const ext = file.slice(file.lastIndexOf('.'));
	const tmp = `${file}.squeeze${ext}`;
	try {
		ffmpeg([
			'-i',
			file,
			'-map',
			'0:a',
			'-c',
			'copy',
			'-map_metadata',
			'-1',
			'-fflags',
			'+bitexact',
			...(ext === '.m4a' ? ['-movflags', '+faststart'] : []),
			tmp
		]);
		const before = statSync(file).size;
		const after = statSync(tmp).size;
		if (after >= before) return 0;
		if (decodedHash(tmp) !== decodedHash(file)) return 0;
		if (Math.abs(probe(tmp).seconds - probe(file).seconds) > 0.001) return 0;
		renameSync(tmp, file);
		return before - after;
	} finally {
		if (existsSync(tmp)) rmSync(tmp);
	}
}
