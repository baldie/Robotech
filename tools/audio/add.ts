/**
 * `npm run audio:add -- <file> [name]` (#1187): the one way new audio comes in.
 *
 *   1. Copies `<file>` (never moves it) into assets/audio/sfx/ as `<name>.wav`,
 *      the master. A WAV parseWav reads (16-bit PCM or 32-bit float) is copied
 *      byte for byte; anything else (24-bit WAV, an ElevenLabs MP3) is decoded
 *      once to 32-bit float WAV, which requantises nothing. The masters are
 *      Git LFS files (.gitattributes).
 *   2. Registers it as a one-shot in its own file `tools/audio/sfx/<name>.sfx.ts`
 *      (#3721), if it is not registered already.
 *   3. Runs `npm run audio:sfx -- <name>`: the silence trim, the encode at the
 *      current settings and the lossless squeeze, and prints the report.
 *
 * `name` defaults to the file's own name, lower-cased, with anything but
 * letters, digits and underscores made an underscore. A different master
 * already under that name is never overwritten: pick another name.
 *
 * Then wire the sound into the game, describe it in `tools/audio/sfx/<name>.sfx.ts`
 * (what it is, its length, its peak) and commit the master with its .ogg and .m4a.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { parseWav } from './loops';
import { ffmpeg } from './ffmpeg';
import { SFX_ENTRIES_DIR, SFX_ENTRY_SUFFIX, SFX_LOOPS, SFX_ONESHOTS } from './sfx-loops';

/** A one-shot name for `file`: its base name, lower-cased, safe as a URL and an identifier. */
export function oneShotName(file: string): string {
	return basename(file, extname(file))
		.toLowerCase()
		.replace(/[^a-z0-9_]+/g, '_')
		.replace(/^_+|_+$/g, '');
}

/** Source of a new `tools/audio/sfx/<name>.sfx.ts` registration file (#3721). */
export function oneShotFileSource(name: string, date: string): string {
	return (
		`import type { SfxOneShot } from '../sfxEntry';\n\n` +
		`// ${name}: added by audio:add on ${date}. Say what it is, its length and peak.\n` +
		`export default { name: '${name}', master: '${name}.wav' } satisfies SfxOneShot;\n`
	);
}

/** Writes `tools/audio/sfx/<name>.sfx.ts` in `dir` when it does not exist yet. Returns its path if created, else null. */
export function writeOneShotFile(dir: string, name: string, date: string): string | null {
	const file = join(dir, `${name}${SFX_ENTRY_SUFFIX}`);
	if (existsSync(file)) return null;
	writeFileSync(file, oneShotFileSource(name, date));
	return file;
}

/** Whether `bytes` is a WAV the encoder reads as it is. */
function readable(bytes: Buffer): boolean {
	try {
		parseWav(bytes);
		return true;
	} catch {
		return false;
	}
}

function main(): void {
	const [file, asked] = process.argv.slice(2);
	if (!file) {
		console.error('Usage: npm run audio:add -- <file> [name]');
		process.exit(1);
	}
	const source = resolve(file);
	if (!existsSync(source)) {
		console.error(`No such file: ${source}`);
		process.exit(1);
	}
	const name = asked ?? oneShotName(source);
	if (!/^[a-z0-9_]+$/.test(name)) {
		console.error(`Name ${name} must be lower-case letters, digits and underscores`);
		process.exit(1);
	}
	const sfx = resolve(import.meta.dirname, '../../assets/audio/sfx');
	const master = join(sfx, `${name}.wav`);
	const bytes = readFileSync(source);
	const asIs = readable(bytes);
	if (existsSync(master)) {
		const same = asIs && readFileSync(master).equals(bytes);
		if (!same) {
			console.error(`${master} exists and differs: pick another name (never overwritten)`);
			process.exit(1);
		}
		console.log(`${name}.wav is already the master; re-encoding it.`);
	} else if (asIs) {
		copyFileSync(source, master);
		console.log(`Copied ${source} to ${master}`);
	} else {
		ffmpeg(['-i', source, '-map', '0:a', '-c:a', 'pcm_f32le', '-map_metadata', '-1', master]);
		console.log(`Decoded ${source} to ${master} (32-bit float WAV)`);
	}
	const known = [...SFX_LOOPS, ...SFX_ONESHOTS].some((s) => s.name === name);
	if (!known) {
		const created = writeOneShotFile(SFX_ENTRIES_DIR, name, new Date().toISOString().slice(0, 10));
		if (created)
			console.log(
				`Registered ${name} in tools/audio/sfx/${name}${SFX_ENTRY_SUFFIX}: describe it there.`
			);
	}
	execFileSync(
		process.execPath,
		['--import', 'tsx', resolve(import.meta.dirname, 'encode-sfx.ts'), name],
		{ stdio: 'inherit' }
	);
	console.log(
		`\nNext: wire ${name} into the game, then commit ${name}.wav (LFS), ${name}.ogg and ${name}.m4a.`
	);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) main();
