/**
 * `npm run audio:add -- <file> [name]` (#1187): the one way new audio comes in.
 *
 *   1. Copies `<file>` (never moves it) into assets/audio/sfx/ as `<name>.wav`,
 *      the master. A WAV parseWav reads (16-bit PCM or 32-bit float) is copied
 *      byte for byte; anything else (24-bit WAV, an ElevenLabs MP3) is decoded
 *      once to 32-bit float WAV, which requantises nothing. The masters are
 *      Git LFS files (.gitattributes).
 *   2. Registers it as a one-shot in tools/audio/sfx-loops.ts, if it is not
 *      there already.
 *   3. Runs `npm run audio:sfx -- <name>`: the silence trim, the encode at the
 *      current settings and the lossless squeeze, and prints the report.
 *
 * `name` defaults to the file's own name, lower-cased, with anything but
 * letters, digits and underscores made an underscore. A different master
 * already under that name is never overwritten: pick another name.
 *
 * Then wire the sound into the game, describe it on its SFX_ONESHOTS entry
 * (what it is, its length, its peak) and commit the master with its .ogg and
 * .m4a.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { parseWav } from './loops';
import { ffmpeg } from './ffmpeg';
import { SFX_LOOPS, SFX_ONESHOTS } from './sfx-loops';

/** Where `audio:add` adds a one-shot: the line it inserts above. */
export const ADD_MARKER = '// `npm run audio:add` registers new one-shots above this line (#1187).';

/** A one-shot name for `file`: its base name, lower-cased, safe as a URL and an identifier. */
export function oneShotName(file: string): string {
	return basename(file, extname(file))
		.toLowerCase()
		.replace(/[^a-z0-9_]+/g, '_')
		.replace(/^_+|_+$/g, '');
}

/** `source` (sfx-loops.ts) with a one-shot entry for `name` added at ADD_MARKER. */
export function registerOneShot(source: string, name: string, date: string): string {
	if (new RegExp(`name: '${name}'`).test(source)) return source;
	const at = source.indexOf(ADD_MARKER);
	if (at < 0) throw new Error(`sfx-loops.ts has lost its audio:add marker: ${ADD_MARKER}`);
	const indent = source.slice(source.lastIndexOf('\n', at) + 1, at);
	const entry =
		`// ${name}: added by audio:add on ${date}. Say what it is, its length and peak.\n` +
		`${indent}{ name: '${name}', master: '${name}.wav' }\n${indent}`;
	// The element before it gains the comma it now needs (no trailing commas here).
	const before = source.slice(0, at).replace(/([^\s,[])(\s*)$/, '$1,$2');
	return before + entry + source.slice(at);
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
	const table = resolve(import.meta.dirname, 'sfx-loops.ts');
	const was = readFileSync(table, 'utf8');
	const known = [...SFX_LOOPS, ...SFX_ONESHOTS].some((s) => s.name === name);
	const now = known ? was : registerOneShot(was, name, new Date().toISOString().slice(0, 10));
	if (now !== was) {
		writeFileSync(table, now);
		console.log(`Registered ${name} in tools/audio/sfx-loops.ts: describe it there.`);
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
