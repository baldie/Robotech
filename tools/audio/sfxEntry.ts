/**
 * Types and assembly helpers for per-sound encoding entries under
 * `tools/audio/sfx/*.sfx.ts` (#3721, following #1805 B). Each `*.sfx.ts` file
 * imports from here — never from `sfx-loops.ts`, which gathers those files.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LimitOptions, Pcm } from './loops';
import type { EncodeSettings } from './encode-settings';
import type { ManualTrim } from './trim';

export const SFX_ENTRY_SUFFIX = '.sfx.ts';

export interface SfxLoop {
	readonly name: string;
	readonly master: string;
	readonly make: (pcm: Pcm) => Pcm;
	/**
	 * dB applied before encoding, for headroom against codec overshoot. The
	 * game must give it back in its gain constant, or the mix changes.
	 */
	readonly gainDb?: number;
	/** Its own encode settings over ENCODE_DEFAULT (tools/audio/encode-settings, #1187). */
	readonly encode?: Partial<EncodeSettings>;
}

/** A sound played once, whole, as recorded: no loop, no guard bands. */
export interface SfxOneShot {
	readonly name: string;
	readonly master: string;
	/** dB applied before encoding, as SfxLoop's. */
	readonly gainDb?: number;
	/**
	 * Ship only this stretch of the master, seconds in: `from` to `to`, faded
	 * in over `fadeInS` and out over `fadeOutS`. The master is never edited
	 * (#850). It wins over the automatic trim.
	 */
	readonly trim?: ManualTrim;
	/**
	 * `false` ships the master whole, as it was before #1187: for a clip the
	 * game seeks into at a measured offset, or loops whole, where cutting its
	 * silence would move what it measured. Otherwise the silence at both ends
	 * is cut automatically (tools/audio/trim, #1187).
	 */
	readonly autoTrim?: false;
	/** Its own encode settings over ENCODE_DEFAULT (tools/audio/encode-settings, #1187). */
	readonly encode?: Partial<EncodeSettings>;
	/**
	 * A peak limiter after the gain (#993, tools/audio/loops limit): brings a
	 * click's peaks in so it plays louder inside the headroom every film use
	 * keeps (core/audio/film), rather than an exception.
	 */
	readonly limit?: LimitOptions;
}

/**
 * The disc's insert click (#993): up 14 dB into a -4 dBFS ceiling, its first
 * clack's spike brought in level with its second, the decay untouched. A
 * click is nearly all peak (21.7 dB from its peak to its loudness as
 * supplied); this takes about 4 dB off that, so it plays 4 LU louder inside
 * the headroom every film use keeps (core/audio/film FILM_USES.discInsert).
 * Limiting it to -20 LUFS inside that headroom took about 28 dB off its peaks
 * and flattened both clacks into one 0.1 s plateau: not a click any more.
 */
export const DISC_INSERT_LIMIT = {
	gainDb: 14,
	limit: { ceilingDb: -4, lookaheadS: 0.001, releaseS: 0.005 }
} as const satisfies Pick<SfxOneShot, 'gainDb' | 'limit'>;

/** One `tools/audio/sfx/*.sfx.ts` file's exports. */
export interface SfxEntryFile {
	/** One-shot entry or entries registered by this file. */
	readonly default?: SfxOneShot | readonly SfxOneShot[];
	/** Additional one-shot entries when a file registers both loops and one-shots. */
	readonly oneshots?: readonly SfxOneShot[];
	/** Loop entries registered by this file. */
	readonly loops?: readonly SfxLoop[];
}

function asArray<T>(value: T | readonly T[] | undefined): readonly T[] {
	if (!value) return [];
	return Array.isArray(value) ? value : [value as T];
}

/**
 * Gathers every one-shot from `files` in sorted file order. Two files claiming
 * the same clip name throw, naming both files.
 */
export function assembleOneShots(
	files: Readonly<Record<string, SfxEntryFile>>
): readonly SfxOneShot[] {
	const out: SfxOneShot[] = [];
	const owner = new Map<string, string>();
	for (const [file, mod] of Object.entries(files).sort(([a], [b]) =>
		a < b ? -1 : a > b ? 1 : 0
	)) {
		const entries = [...asArray(mod.default), ...asArray(mod.oneshots)];
		for (const entry of entries) {
			const other = owner.get(entry.name);
			if (other) throw new Error(`one-shot '${entry.name}' is in both ${other} and ${file}`);
			owner.set(entry.name, file);
			out.push(entry);
		}
	}
	return out;
}

/**
 * Combines `base` loops with any `loops` exported by `files` in sorted file
 * order. Two definitions of the same loop name throw.
 */
export function assembleLoops(
	base: readonly SfxLoop[],
	files: Readonly<Record<string, SfxEntryFile>>
): readonly SfxLoop[] {
	const out: SfxLoop[] = [...base];
	const owner = new Map<string, string>(base.map((l) => [l.name, 'sfx-loops.ts']));
	for (const [file, mod] of Object.entries(files).sort(([a], [b]) =>
		a < b ? -1 : a > b ? 1 : 0
	)) {
		for (const loop of asArray(mod.loops)) {
			const other = owner.get(loop.name);
			if (other) throw new Error(`loop '${loop.name}' is in both ${other} and ${file}`);
			owner.set(loop.name, file);
			out.push(loop);
		}
	}
	return out;
}

/** Reads every `*.sfx.ts` file from `dir`, keyed by file name. */
export async function loadSfxEntries(dir: string): Promise<Record<string, SfxEntryFile>> {
	const names = readdirSync(dir)
		.filter((f) => f.endsWith(SFX_ENTRY_SUFFIX))
		.sort();
	return Object.fromEntries(
		await Promise.all(
			names.map(
				async (f) => [f, (await import(pathToFileURL(join(dir, f)).href)) as SfxEntryFile] as const
			)
		)
	);
}
