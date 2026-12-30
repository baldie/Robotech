/**
 * Player-supplied local music (#3581): catalog of music moments, forgiving file
 * name matching, and Settings menu rows. Engine-free and pure.
 *
 * David's own score ships and plays by default (#3471). A player who wants
 * their own music picks a folder (or files) on their device; matching files
 * override the game's track locally and never leave the device.
 */

export type MusicMomentId =
	| 'start'
	| 'disc'
	| 'cityIntruders'
	| 'waveComplete'
	| 'earthCalm'
	| 'earthStealth'
	| 'earthNewWave'
	| 'earthBattle'
	| 'earthDanger'
	| 'earthTriumph'
	| 'earthOpening'
	| 'earthRide'
	| 'earthHallucination'
	| 'credits';

export interface MusicMoment {
	readonly id: MusicMomentId;
	/** Player-facing name in Settings (Decision 0025 applies). */
	readonly label: string;
	/**
	 * Expected file name stem (without extension), shown in the menu.
	 * Keep all names in this one list so replacing or adding a moment updates
	 * matching, playback and the Settings UI together.
	 */
	readonly fileName: string;
	/** Whether this moment loops (`true`) or plays once and returns to what fits (`false`). */
	readonly loop: boolean;
	/**
	 * Continuous moment to fall back to when a looping moment has neither a
	 * player file nor a game track yet (`undefined` falls back to `start` / game default).
	 */
	readonly fallback?: MusicMomentId;
	/** Whether the game currently wires this slot into playback. */
	readonly inGame: boolean;
	/** Whether the game currently ships its own audio track for this slot. */
	readonly hasDefaultTrack: boolean;
}

/**
 * Every music moment in one list (#3471, #3581, #3719).
 * Adding a new moment is adding one entry here and its branch in
 * `core/audio/musicMoment.ts`. `earthHallucination` (#3713) has no branch there:
 * it plays over the soundtrack from `ui/hallucinationAudio.ts`, on the spell's clock.
 * `earthOpening`, `earthRide` and `credits` stay `inGame: false` until their
 * #3471 / #3411 slots wire them.
 */
export const MUSIC_MOMENTS: readonly MusicMoment[] = [
	{
		id: 'start',
		label: 'Start of the game',
		fileName: 'game_music_start_loop',
		loop: true,
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'disc',
		label: "Idol's disc",
		fileName: 'idol_song',
		loop: true,
		inGame: true,
		hasDefaultTrack: true
	},
	{
		id: 'cityIntruders',
		label: 'Intruder waves (City Section 2)',
		fileName: 'city_music_intruders',
		loop: true,
		fallback: 'start',
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'waveComplete',
		label: 'Wave complete',
		fileName: 'biome_wave_complete',
		loop: false,
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'earthCalm',
		label: 'Walking unthreatened between waves',
		fileName: 'earth_music_calm_loop',
		loop: true,
		fallback: 'start',
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'earthStealth',
		label: 'Invid prowling and looking in windows',
		fileName: 'earth_music_stealth_loop',
		loop: true,
		fallback: 'start',
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'earthNewWave',
		label: 'New wave of Invid',
		fileName: 'earth_music_new_wave',
		loop: false,
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'earthBattle',
		label: 'Transforming to do battle',
		fileName: 'earth_music_battle_loop',
		loop: true,
		fallback: 'start',
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'earthDanger',
		label: 'Lots of powerful Invid around',
		fileName: 'earth_music_danger_loop',
		loop: true,
		fallback: 'earthBattle',
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'earthTriumph',
		label: 'Multiple downed Invid',
		fileName: 'earth_music_triumph',
		loop: false,
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'earthOpening',
		label: "Earth's opening",
		fileName: 'earth_music_opening',
		loop: false,
		inGame: false,
		hasDefaultTrack: false
	},
	{
		id: 'earthRide',
		label: 'Ride into town',
		fileName: 'earth_music_ride',
		loop: true,
		inGame: false,
		hasDefaultTrack: false
	},
	{
		id: 'earthHallucination',
		label: 'Flowers of Life',
		fileName: 'earth_music_invid_hallucination',
		loop: false,
		inGame: true,
		hasDefaultTrack: false
	},
	{
		id: 'credits',
		label: 'Credits',
		fileName: 'earth_music_credits',
		loop: true,
		inGame: false,
		hasDefaultTrack: false
	}
] as const;

/** Quick lookup of moment metadata by id. */
export const MUSIC_MOMENT_BY_ID: Readonly<Record<MusicMomentId, MusicMoment>> = Object.fromEntries(
	MUSIC_MOMENTS.map((m) => [m.id, m])
) as Record<MusicMomentId, MusicMoment>;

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
export const AUDIO_EXTENSIONS: ReadonlySet<string> = new Set([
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

const LEADING_TRACK_RE = /^(?:\d{1,3}(?:[-.]\d{1,3})?\s*[-_.)\]:]+\s*|\d{1,3}\s+)(?=\S)/;
/** Personal swap-in prefix (#3719): `s_` (or `s-` / `s `, case-insensitive). */
const SWAP_PREFIX_RE = /^s[_\s-]+(?=\S)/i;
/** Trailing `_loop` (or `-loop` / ` loop`, case-insensitive) ignored when matching (#3719). */
const LOOP_SUFFIX_RE = /[\s_-]+loop$/i;

function stemOf(fileName: string): string {
	const base = fileBaseName(fileName);
	const dot = base.lastIndexOf('.');
	return dot > 0 ? base.slice(0, dot) : base;
}

function withoutTrackNumber(stem: string): string {
	const trimmed = stem.trim();
	return trimmed.replace(LEADING_TRACK_RE, '') || trimmed;
}

/** Whether a file name carries David's personal `s_` swap-in prefix (#3719). */
export function isSwapTrackFileName(fileName: string): boolean {
	return SWAP_PREFIX_RE.test(withoutTrackNumber(stemOf(fileName)));
}

/**
 * Normalizes a track stem (no file extension) for forgiving matching:
 * ignores capitals, spaces, dashes, underscores, a leading track number
 * (e.g. `01 - `, `1. `, `02_`, `03) `, `1-02 `, `01 `), a leading `s_`
 * swap-in prefix (#3719), and a trailing `_loop` suffix (#3719).
 */
export function normalizeTrackStem(stem: string): string {
	const base = withoutTrackNumber(stem);
	const withoutSwap = base.replace(SWAP_PREFIX_RE, '') || base;
	const withoutLoop = withoutSwap.replace(LOOP_SUFFIX_RE, '') || withoutSwap;
	return withoutLoop.toLowerCase().replace(/[\s_-]+/g, '');
}

/** Strips path and final file extension, then normalizes for matching. */
export function normalizeTrackFileName(fileName: string): string {
	return normalizeTrackStem(stemOf(fileName));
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
 * Prefers `s_` swap-in files over non-`s_` files (#3719), then shallower paths
 * (top-level folder over subfolders), then sorted filename order so selection
 * is deterministic.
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
			const swap = Number(isSwapTrackFileName(b.name)) - Number(isSwapTrackFileName(a.name));
			if (swap !== 0) return swap;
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
