// Every sound the game fetches only where it is needed, by file name (#570,
// #3721): gathered from each `*Audio.ts` module's `lazySfx` export so new
// sounds register from their own file without editing a shared list.
//
// Imported only by the audio check's probe (engineAudio AudioProbe.lazyFiles),
// never by the game's boot path.
/// <reference types="vite/client" />

export interface SfxUrls {
	readonly ogg: string | null;
	readonly aac: string | null;
}

export type LazySfxMap = Readonly<Record<string, SfxUrls>>;

/** What a lazy `*Audio.ts` file exports when it owns files the audio check must decode (#3721). */
export interface LazySfxModule {
	readonly lazySfx?: LazySfxMap | (() => LazySfxMap);
}

const MODULES = import.meta.glob<LazySfxModule>(['./**/*Audio.ts', '!./engineAudio.ts'], {
	eager: true
});

/** `name.ogg` and `name.m4a` for each sound, as the check's judge names them. */
export function byFileName(sounds: LazySfxMap): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [name, { ogg, aac }] of Object.entries(sounds)) {
		if (ogg) out[`${name}.ogg`] = ogg;
		if (aac) out[`${name}.m4a`] = aac;
	}
	return out;
}

/**
 * Builds the audio check's URL map from discovered `*Audio.ts` modules, keyed
 * by path. Two modules claiming the same clip name throw, naming both files.
 */
export function assembleLazySfx(
	modules: Readonly<Record<string, LazySfxModule>>
): Record<string, string> {
	const sounds: Record<string, SfxUrls> = {};
	const owner = new Map<string, string>();
	for (const [path, mod] of Object.entries(modules).sort(([a], [b]) =>
		a < b ? -1 : a > b ? 1 : 0
	)) {
		if (!Object.hasOwn(mod, 'lazySfx') || !mod.lazySfx) continue;
		const entries = typeof mod.lazySfx === 'function' ? mod.lazySfx() : mod.lazySfx;
		for (const [name, urls] of Object.entries(entries)) {
			const other = owner.get(name);
			if (other) throw new Error(`lazySfx '${name}' is in both ${other} and ${path}`);
			owner.set(name, path);
			sounds[name] = urls;
		}
	}
	return byFileName(sounds);
}

export function lazySfxFiles(): Record<string, string> {
	return assembleLazySfx(MODULES);
}
