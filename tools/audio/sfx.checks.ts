// Shared by sfx-loops.test.ts (the encoded files and the arithmetic) and
// sfx-loops.bake.test.ts (the same files against their wav masters, which
// live in Git LFS and so stay out of the edit loop, #814).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const SFX_DIR = resolve(import.meta.dirname, '../../assets/audio/sfx');

/** The committed loops.json: each loop's start and end, in seconds. */
export const LOOP_POINTS = JSON.parse(readFileSync(join(SFX_DIR, 'loops.json'), 'utf8')) as Record<
	string,
	{ start: number; end: number }
>;

/**
 * Length in seconds of an Ogg Vorbis or Opus file, from its last page's
 * granule position over the stream's rate: no decoder needed.
 */
export function oggSeconds(bytes: Buffer): number {
	const last = bytes.lastIndexOf('OggS', bytes.length, 'latin1');
	const granule = Number(bytes.readBigInt64LE(last + 6));
	// Opus (#1007): the granule counts 48 kHz samples, its pre-skip included.
	const opus = bytes.indexOf('OpusHead', 0, 'latin1');
	if (opus >= 0) return (granule - bytes.readUInt16LE(opus + 10)) / 48_000;
	const id = bytes.indexOf('\x01vorbis', 0, 'latin1');
	return granule / bytes.readUInt32LE(id + 12);
}
