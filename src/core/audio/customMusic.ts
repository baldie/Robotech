/**
 * Player-supplied local music (#3581): catalog of music moments, forgiving file
 * name matching, and Settings menu rows. Engine-free and pure.
 *
 * David's own score ships and plays by default (#3471). A player who wants
 * their own music picks a folder (or files) on their device; matching files
 * override the game's track locally and never leave the device.
 */

export type MusicMomentId =
	'start' | 'disc' | 'earthOpening' | 'earthRide' | 'earthFight' | 'earthHallucination' | 'credits';

export interface MusicMoment {
	readonly id: MusicMomentId;
	/** Player-facing name in Settings (Decision 0025 applies). */
	readonly label: string;
	/**
	 * Expected file name stem (without extension), shown in the menu.
	 * Working names from #3471 until David's final names arrive — keep all
	 * names in this one list so replacing them updates matching and the UI
	 * together.
	 */
	readonly fileName: string;
	/** Whether the game currently wires this slot into playback. */
	readonly inGame: boolean;
	/** Whether the game currently ships its own audio track for this slot. */
	readonly hasDefaultTrack: boolean;
}

/**
 * The music moments in one list (#3471, #3713).
 * Active slots have `inGame: true`; each remaining Earth/credits moment joins
 * when its slot lands with #3471 or #3411.
 */
export const MUSIC_MOMENTS: readonly MusicMoment[] = [
	{
		id: 'start',
		label: 'Start of the game',
		fileName: 'game_music_start_loop',
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'disc',
		label: "Idol's disc",
		fileName: 'idol_song',
		inGame: true,
		hasDefaultTrack: true
	},
	{
		id: 'earthOpening',
		label: "Earth's opening",
		fileName: 'earth_music_opening',
		inGame: false,
		hasDefaultTrack: false
	},
	{
		id: 'earthRide',
		label: 'Ride into town',
		fileName: 'earth_music_ride',
		inGame: false,
		hasDefaultTrack: false
	},
	{
		id: 'earthFight',
		label: 'Fights on Earth',
		fileName: 'earth_music_fight_loop',
		inGame: false,
		hasDefaultTrack: false
	},
	{
		id: 'earthHallucination',
		label: 'Flowers of Life',
		fileName: 'earth_music_invid_hallucination',
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'credits',
		label: 'Credits',
		fileName: 'earth_music_credits',
		inGame: false,
		hasDefaultTrack: false
	}
] as const;

/** The slots currently wired in the game. */
export const ACTIVE_MUSIC_MOMENTS: readonly MusicMoment[] = MUSIC_MOMENTS.filter((m) => m.inGame);

/**
 * Flip to `true` once David's final file names replace the #3471 working names
 * in `MUSIC_MOMENTS`. Until then, only unlocked devices (#1597) show the option
 * in Settings so players do not learn temporary names. Once `true`, every
 * player gets the option right in Settings (never in Experimental).
 */
export const CUSTOM_MUSIC_PUBLIC = false;

/** Whether Settings shows "Play your own music" on this device. */
export function customMusicShown(unlocked: boolean): boolean {
	return CUSTOM_MUSIC_PUBLIC || unlocked;
}

/** Audio file extensions accepted when MIME type is empty or generic. */
const AUDIO_EXTENSIONS = new Set([
	'mp3',
	'ogg',
	'oga',
	'opus',
	'm4a',
	'aac',
	'wav',
	'flac',
	'webm',
	'mp4',
	'aif',
	'aiff',
	'caf',
	'mka',
	'weba'
]);

/** Extracts the file's basename from a filename or relative path. */
export function fileBaseName(nameOrPath: string): string {
	return nameOrPath.split(/[\\/]/).pop() ?? nameOrPath;
}

/**
 * Whether a file looks like an audio track. Skips dotfiles (including macOS
 * `._*` resource forks) and non-audio files such as album art or lyrics so
 * they never shadow a matching song.
 */
export function isAudioFileName(fileName: string, mimeType = ''): boolean {
	const base = fileBaseName(fileName).trim();
	if (!base || base.startsWith('.')) return false;
	const mime = mimeType.trim().toLowerCase();
	if (mime.startsWith('audio/')) return true;
	const dot = base.lastIndexOf('.');
	if (dot <= 0) return false;
	const ext = base.slice(dot + 1).toLowerCase();
	return AUDIO_EXTENSIONS.has(ext);
}

/**
 * Normalizes a track stem (no file extension) for forgiving matching:
 * ignores capitals, spaces, dashes, underscores, and a leading track number
 * (e.g. `01 - `, `1. `, `02_`, `03) `, `1-02 `, `01 `).
 */
export function normalizeTrackStem(stem: string): string {
	const trimmed = stem.trim();
	const withoutTrack = trimmed.replace(
		/^(?:\d{1,3}(?:[-.]\d{1,3})?\s*[-_.)\]:]+\s*|\d{1,3}\s+)(?=\S)/,
		''
	);
	return (withoutTrack || trimmed).toLowerCase().replace(/[\s_-]+/g, '');
}

/** Strips path and final file extension, then normalizes for matching. */
export function normalizeTrackFileName(fileName: string): string {
	const base = fileBaseName(fileName);
	const dot = base.lastIndexOf('.');
	const stem = dot > 0 ? base.slice(0, dot) : base;
	return normalizeTrackStem(stem);
}

export interface FileCandidate {
	readonly name: string;
	readonly type?: string;
	/** Optional relative path (e.g. `webkitRelativePath`) to prefer top-level files. */
	readonly path?: string;
}

function pathDepth(path: string | undefined): number {
	if (!path) return 0;
	return path.split(/[\\/]/).filter(Boolean).length;
}

/**
 * Matches candidate audio files against `moments` using forgiving names.
 * Prefers shallower paths (top-level folder over subfolders), then sorted
 * filename order so selection is deterministic.
 */
export function matchMusicFiles<T extends FileCandidate>(
	files: readonly T[],
	moments: readonly MusicMoment[] = ACTIVE_MUSIC_MOMENTS
): Partial<Record<MusicMomentId, T>> {
	const byStem = new Map<string, MusicMomentId>();
	for (const moment of moments) {
		byStem.set(normalizeTrackStem(moment.fileName), moment.id);
	}
	const audio = files
		.filter((f) => isAudioFileName(f.name, f.type))
		.sort((a, b) => {
			const depth = pathDepth(a.path) - pathDepth(b.path);
			if (depth !== 0) return depth;
			return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
		});
	const matched: Partial<Record<MusicMomentId, T>> = {};
	for (const file of audio) {
		const id = byStem.get(normalizeTrackFileName(file.name));
		if (id && !matched[id]) matched[id] = file;
	}
	return matched;
}

export type SlotStatus =
	| { readonly kind: 'default' }
	| { readonly kind: 'custom'; readonly fileName: string }
	| { readonly kind: 'missing'; readonly fileName?: string }
	| { readonly kind: 'unplayable'; readonly fileName?: string }
	| { readonly kind: 'needsPermission' };

export type CustomMusicNotice =
	| 'none'
	| 'needsPermission'
	| 'permissionDenied'
	| 'folderMissing'
	| 'storageCleared'
	| 'quotaExceeded'
	| 'noMatches'
	| 'padBlocked';

export interface CustomMusicSnapshot {
	/** Whether the user has picked (or previously had) a custom music selection. */
	readonly active: boolean;
	/** Whether a saved directory handle waits for one-press permission after reload. */
	readonly needsPermission: boolean;
	/** Whether the Settings details panel should be shown. */
	readonly showPanel: boolean;
	/** Status per active moment. */
	readonly slots: Readonly<Partial<Record<MusicMomentId, SlotStatus>>>;
	/** Plain status note for the menu, if any. */
	readonly notice: CustomMusicNotice;
}

export interface CustomMusicRow {
	readonly id: MusicMomentId;
	readonly label: string;
	readonly fileName: string;
	readonly status: string;
	readonly isCustom: boolean;
}

function defaultTrackStatus(moment: MusicMoment): string {
	return moment.hasDefaultTrack ? "Game's track" : "Game's track (silent for now)";
}

/** One Settings row per music moment, showing what plays and what file name it looks for. */
export function customMusicRows(
	snapshot: CustomMusicSnapshot,
	moments: readonly MusicMoment[] = ACTIVE_MUSIC_MOMENTS
): CustomMusicRow[] {
	return moments.map((moment) => {
		const slot = snapshot.slots[moment.id] ?? { kind: 'default' };
		const fallback = defaultTrackStatus(moment);
		switch (slot.kind) {
			case 'custom':
				return {
					id: moment.id,
					label: moment.label,
					fileName: moment.fileName,
					status: `Your file: ${slot.fileName}`,
					isCustom: true
				};
			case 'missing':
				return {
					id: moment.id,
					label: moment.label,
					fileName: moment.fileName,
					status: `File missing — ${fallback.toLowerCase()}`,
					isCustom: false
				};
			case 'unplayable':
				return {
					id: moment.id,
					label: moment.label,
					fileName: moment.fileName,
					status: `Couldn't play — ${fallback.toLowerCase()}`,
					isCustom: false
				};
			case 'needsPermission':
				return {
					id: moment.id,
					label: moment.label,
					fileName: moment.fileName,
					status: `Needs folder access — ${fallback.toLowerCase()}`,
					isCustom: false
				};
			default:
				return {
					id: moment.id,
					label: moment.label,
					fileName: moment.fileName,
					status: fallback,
					isCustom: false
				};
		}
	});
}

/** Short lamp text on the primary button when a selection is active. */
export function customMusicBadge(
	snapshot: CustomMusicSnapshot,
	moments: readonly MusicMoment[] = ACTIVE_MUSIC_MOMENTS
): string {
	if (snapshot.needsPermission) return 'Needs access';
	if (!snapshot.active) return '';
	const customCount = moments.filter((m) => snapshot.slots[m.id]?.kind === 'custom').length;
	return `${customCount} of ${moments.length}`;
}

/** Plain helper line under the primary button. */
export function customMusicAbout(
	snapshot: CustomMusicSnapshot,
	moments: readonly MusicMoment[] = ACTIVE_MUSIC_MOMENTS
): string {
	const names = moments.map((m) => m.fileName).join(', ');
	if (!snapshot.active && !snapshot.needsPermission) {
		return `Pick a folder on your device. Looks for: ${names}.`;
	}
	return 'Files stay on your device. Missing or unplayable files fall back to the game.';
}

/** Plain status line for notices (permission, evicted storage, quota, gamepad, no matches). */
export function customMusicNoticeText(notice: CustomMusicNotice): string {
	switch (notice) {
		case 'needsPermission':
			return 'Press Allow folder access below to use your saved music folder after reload.';
		case 'permissionDenied':
			return "Folder access was refused. Playing the game's music.";
		case 'folderMissing':
			return "Your saved music folder couldn't be found. Playing the game's music.";
		case 'storageCleared':
			return 'This browser cleared your saved music. Pick your folder again to restore it.';
		case 'quotaExceeded':
			return "Playing for this visit, but this browser didn't have room to keep the files after reload.";
		case 'noMatches':
			return 'No matching audio files found there. Check the file names below, or pick files.';
		case 'padBlocked':
			return "Click or tap to pick from your device — gamepads can't open the file picker.";
		default:
			return '';
	}
}
