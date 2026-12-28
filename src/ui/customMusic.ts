/**
 * Manages player-supplied local music (#3581): picking a folder or files,
 * persisting across reloads via IndexedDB, streaming via object URLs (never
 * decoding whole songs to memory), live fallback on missing/unplayable files,
 * and one-press return to the game's own score.
 *
 * Privacy rule: files, file names and lengths never leave the device and never
 * appear in thrown errors, crash reports, frame captures, scores or network
 * messages.
 */
import {
	ACTIVE_MUSIC_MOMENTS,
	matchMusicFiles,
	type CustomMusicNotice,
	type CustomMusicSnapshot,
	type FileCandidate,
	type MusicMomentId,
	type SlotStatus
} from '../core/audio/customMusic';
import {
	createBrowserCustomMusicStorage,
	type CustomMusicStorage,
	type DirectoryHandleLike,
	type FileHandleLike,
	type StoredBlobTrack,
	type StoredCustomMusic
} from './customMusicStore';

export type DirectoryPickerFn = (options?: { mode?: 'read' }) => Promise<DirectoryHandleLike>;

export interface PickedFileLike {
	readonly name: string;
	readonly type: string;
	readonly webkitRelativePath?: string;
	readonly blob?: Blob;
}

export interface CustomMusicDeps {
	readonly storage?: CustomMusicStorage;
	/** Native `window.showDirectoryPicker` when available (Chrome/Edge desktop & Android). */
	readonly showDirectoryPicker?: DirectoryPickerFn | null;
	readonly createObjectURL?: (blob: Blob) => string;
	readonly revokeObjectURL?: (url: string) => void;
}

export interface CustomMusicController {
	/** Whether native `showDirectoryPicker` is available in this browser. */
	readonly hasDirectoryPicker: boolean;
	/** Current UI state snapshot. */
	snapshot(): CustomMusicSnapshot;
	/** Object URL for a slot if a player file is currently active there, else null. */
	urlFor(id: MusicMomentId): string | null;
	/** Subscribes to state/track changes; returns an unsubscribe function. */
	subscribe(listener: () => void): () => void;
	/** Restores a prior selection in the background without blocking boot. */
	restore(): Promise<void>;
	/**
	 * Picks a folder via `showDirectoryPicker`. Returns:
	 * - `'picked'` if a folder was chosen and applied
	 * - `'cancelled'` if the player closed the picker
	 * - `'fallback'` if `showDirectoryPicker` is missing or refused, so the UI
	 *   can open `<input webkitdirectory>` or `<input multiple>` instead.
	 */
	pickDirectory(): Promise<'picked' | 'cancelled' | 'fallback'>;
	/** Applies files chosen via `<input webkitdirectory>` or `<input multiple>`. */
	applyFiles(files: readonly (File | PickedFileLike)[]): Promise<void>;
	/** Re-requests read permission on a saved directory handle after reload. */
	allowAccess(): Promise<void>;
	/** Reports that a custom track failed to play; falls back that slot only. */
	reportUnplayable(id: MusicMomentId): void;
	/** Records a plain notice (e.g. gamepad cannot open browser file picker). */
	setNotice(notice: CustomMusicNotice): void;
	/** One press back to the game's own music; forgets stored files and revokes URLs. */
	clear(): Promise<void>;
}

function browserDirectoryPicker(): DirectoryPickerFn | null {
	const win = globalThis as { showDirectoryPicker?: DirectoryPickerFn };
	return typeof win.showDirectoryPicker === 'function'
		? (options) => win.showDirectoryPicker!(options)
		: null;
}

function isAbortError(error: unknown): boolean {
	return (
		!!error && typeof error === 'object' && (error as { name?: unknown }).name === 'AbortError'
	);
}

function isNotFoundError(error: unknown): boolean {
	return (
		!!error && typeof error === 'object' && (error as { name?: unknown }).name === 'NotFoundError'
	);
}

function isFileEntry(
	entry: FileHandleLike | { kind: 'file' | 'directory' }
): entry is FileHandleLike {
	return entry.kind === 'file' && typeof (entry as FileHandleLike).getFile === 'function';
}

export function createCustomMusic(deps: CustomMusicDeps = {}): CustomMusicController {
	const storage = deps.storage ?? createBrowserCustomMusicStorage();
	const showDirectoryPicker =
		deps.showDirectoryPicker === undefined ? browserDirectoryPicker() : deps.showDirectoryPicker;
	const createObjectURL = deps.createObjectURL ?? ((blob: Blob) => URL.createObjectURL(blob));
	const revokeObjectURL = deps.revokeObjectURL ?? ((url: string) => URL.revokeObjectURL(url));

	const listeners = new Set<() => void>();
	const urls = new Map<MusicMomentId, string>();
	let savedDirectory: DirectoryHandleLike | null = null;
	let savedExpectedSlots: readonly MusicMomentId[] = [];
	let state: CustomMusicSnapshot = {
		active: false,
		needsPermission: false,
		showPanel: false,
		slots: {},
		notice: 'none'
	};
	/** Generation counter so an older async restore/scan never overwrites a newer user action. */
	let generation = 0;

	function emit() {
		for (const listener of listeners) listener();
	}

	function setState(next: CustomMusicSnapshot) {
		state = next;
		emit();
	}

	function revoke(url: string) {
		try {
			revokeObjectURL(url);
		} catch {
			// Never fail on URL cleanup.
		}
	}

	/**
	 * Swaps the songs and the state together, then revokes the old songs' URLs:
	 * the listeners move the `<audio>` elements off them first, so none is ever
	 * playing a URL that is gone.
	 */
	function swapSongs(nextUrls: ReadonlyMap<MusicMomentId, string>, next: CustomMusicSnapshot) {
		const old = [...urls.values()];
		urls.clear();
		for (const [id, url] of nextUrls) urls.set(id, url);
		setState(next);
		for (const url of old) revoke(url);
	}

	/**
	 * Keeps the choice for the next visit. One that cannot be kept takes the
	 * earlier one with it, or that would be back after a reload.
	 */
	async function persist(record: StoredCustomMusic, gen: number) {
		const saved = await storage.save(record);
		if (gen !== generation || saved === 'ok') return;
		await storage.clear();
		if (gen !== generation) return;
		if (saved === 'quota' && urls.size > 0) setState({ ...state, notice: 'quotaExceeded' });
	}

	async function scanDirectory(
		handle: DirectoryHandleLike,
		expectedSlots: readonly MusicMomentId[],
		gen: number,
		keep: boolean
	): Promise<void> {
		const entries: (FileCandidate & { handle: FileHandleLike })[] = [];
		try {
			for await (const entry of handle.values()) {
				if (gen !== generation) return;
				if (isFileEntry(entry)) {
					entries.push({ name: entry.name, handle: entry });
				}
			}
		} catch (error) {
			if (gen !== generation) return;
			savedDirectory = null;
			savedExpectedSlots = [];
			swapSongs(new Map(), {
				active: false,
				needsPermission: false,
				showPanel: true,
				slots: {},
				notice: isNotFoundError(error) ? 'folderMissing' : 'permissionDenied'
			});
			return;
		}
		if (gen !== generation) return;

		const matched = matchMusicFiles(entries, ACTIVE_MUSIC_MOMENTS);
		const nextSlots: Partial<Record<MusicMomentId, SlotStatus>> = {};
		const nextUrls = new Map<MusicMomentId, string>();
		const matchedIds: MusicMomentId[] = [];

		for (const moment of ACTIVE_MUSIC_MOMENTS) {
			const candidate = matched[moment.id];
			if (!candidate) {
				if (expectedSlots.includes(moment.id)) {
					nextSlots[moment.id] = { kind: 'missing' };
				}
				continue;
			}
			try {
				const file = await candidate.handle.getFile();
				if (gen !== generation) {
					for (const url of nextUrls.values()) revokeObjectURL(url);
					return;
				}
				nextUrls.set(moment.id, createObjectURL(file));
				nextSlots[moment.id] = { kind: 'custom', fileName: candidate.name };
				matchedIds.push(moment.id);
			} catch {
				// File vanished or became unreadable between listing and opening: fall back that slot only.
				nextSlots[moment.id] = { kind: 'missing', fileName: candidate.name };
			}
		}
		if (gen !== generation) {
			for (const url of nextUrls.values()) revokeObjectURL(url);
			return;
		}

		savedDirectory = handle;
		savedExpectedSlots = matchedIds;
		swapSongs(nextUrls, {
			active: true,
			needsPermission: false,
			showPanel: true,
			slots: nextSlots,
			notice: matchedIds.length === 0 ? 'noMatches' : 'none'
		});
		if (keep) await persist({ kind: 'directory', handle, matchedSlots: matchedIds }, gen);
	}

	return {
		hasDirectoryPicker: showDirectoryPicker !== null,

		snapshot: () => state,

		urlFor: (id) => urls.get(id) ?? null,

		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},

		async restore() {
			const gen = ++generation;
			const { record, evicted } = await storage.load();
			if (gen !== generation) return;

			if (!record) {
				if (evicted) {
					setState({
						active: false,
						needsPermission: false,
						showPanel: true,
						slots: {},
						notice: 'storageCleared'
					});
				}
				return;
			}

			if (record.kind === 'directory') {
				savedDirectory = record.handle;
				savedExpectedSlots = record.matchedSlots ?? [];
				let perm: 'granted' | 'denied' | 'prompt' = 'granted';
				if (typeof record.handle.queryPermission === 'function') {
					try {
						perm = await record.handle.queryPermission({ mode: 'read' });
					} catch {
						perm = 'denied';
					}
				}
				if (gen !== generation) return;
				if (perm === 'granted') {
					await scanDirectory(record.handle, savedExpectedSlots, gen, false);
					return;
				}
				if (perm === 'prompt') {
					const slots: Partial<Record<MusicMomentId, SlotStatus>> = {};
					for (const id of savedExpectedSlots) slots[id] = { kind: 'needsPermission' };
					setState({
						active: true,
						needsPermission: true,
						showPanel: true,
						slots,
						notice: 'needsPermission'
					});
					return;
				}
				// Permission denied: fall back cleanly to the game's tracks.
				setState({
					active: false,
					needsPermission: false,
					showPanel: true,
					slots: {},
					notice: 'permissionDenied'
				});
				return;
			}

			// Stored blob files (Firefox / Safari / file picker fallback).
			const nextSlots: Partial<Record<MusicMomentId, SlotStatus>> = {};
			const nextUrls = new Map<MusicMomentId, string>();
			for (const moment of ACTIVE_MUSIC_MOMENTS) {
				const entry = record.files[moment.id];
				if (!entry || !entry.blob) continue;
				try {
					nextUrls.set(moment.id, createObjectURL(entry.blob));
					nextSlots[moment.id] = { kind: 'custom', fileName: entry.name };
				} catch {
					nextSlots[moment.id] = { kind: 'unplayable', fileName: entry.name };
				}
			}
			swapSongs(nextUrls, {
				active: true,
				needsPermission: false,
				showPanel: true,
				slots: nextSlots,
				notice: nextUrls.size === 0 ? 'noMatches' : 'none'
			});
		},

		async pickDirectory() {
			if (!showDirectoryPicker) return 'fallback';
			let handle: DirectoryHandleLike;
			try {
				handle = await showDirectoryPicker({ mode: 'read' });
			} catch (error) {
				if (isAbortError(error)) return 'cancelled';
				// Unsupported context (e.g. restricted WebView): let caller fall back to <input>.
				return 'fallback';
			}
			const gen = ++generation;
			await scanDirectory(handle, [], gen, true);
			return 'picked';
		},

		async applyFiles(rawFiles) {
			const gen = ++generation;
			const candidates = rawFiles.map((file) => {
				const blob = file instanceof Blob ? file : (file.blob ?? new Blob());
				return {
					name: file.name,
					type: file.type,
					...(file.webkitRelativePath ? { path: file.webkitRelativePath } : {}),
					blob
				};
			});
			const matched = matchMusicFiles(candidates, ACTIVE_MUSIC_MOMENTS);
			const nextSlots: Partial<Record<MusicMomentId, SlotStatus>> = {};
			const nextUrls = new Map<MusicMomentId, string>();
			const toStore: Partial<Record<MusicMomentId, StoredBlobTrack>> = {};

			for (const moment of ACTIVE_MUSIC_MOMENTS) {
				const picked = matched[moment.id];
				if (!picked) continue;
				try {
					nextUrls.set(moment.id, createObjectURL(picked.blob));
					nextSlots[moment.id] = { kind: 'custom', fileName: picked.name };
					toStore[moment.id] = { blob: picked.blob, name: picked.name };
				} catch {
					nextSlots[moment.id] = { kind: 'unplayable', fileName: picked.name };
				}
			}

			savedDirectory = null;
			savedExpectedSlots = [];
			swapSongs(nextUrls, {
				active: true,
				needsPermission: false,
				showPanel: true,
				slots: nextSlots,
				notice: nextUrls.size === 0 ? 'noMatches' : 'none'
			});
			// Nothing matched: nothing to keep, and the songs picked before are forgotten too.
			if (nextUrls.size > 0) await persist({ kind: 'files', files: toStore }, gen);
			else await storage.clear();
		},

		async allowAccess() {
			if (!savedDirectory) return;
			const handle = savedDirectory;
			const expected = savedExpectedSlots;
			const gen = ++generation;
			let perm: 'granted' | 'denied' | 'prompt' = 'granted';
			if (typeof handle.requestPermission === 'function') {
				try {
					perm = await handle.requestPermission({ mode: 'read' });
				} catch {
					perm = 'denied';
				}
			}
			if (gen !== generation) return;
			if (perm !== 'granted') {
				setState({
					active: false,
					needsPermission: false,
					showPanel: true,
					slots: {},
					notice: 'permissionDenied'
				});
				return;
			}
			await scanDirectory(handle, expected, gen, true);
		},

		reportUnplayable(id) {
			const current = state.slots[id];
			if (!current || current.kind !== 'custom') return;
			const broken = urls.get(id);
			urls.delete(id);
			setState({
				...state,
				slots: {
					...state.slots,
					[id]: { kind: 'unplayable', fileName: current.fileName }
				}
			});
			if (broken) revoke(broken);
		},

		setNotice(notice) {
			if (state.notice === notice) return;
			setState({
				...state,
				notice
			});
		},

		async clear() {
			generation++;
			savedDirectory = null;
			savedExpectedSlots = [];
			swapSongs(new Map(), {
				active: false,
				needsPermission: false,
				showPanel: false,
				slots: {},
				notice: 'none'
			});
			await storage.clear();
		}
	};
}
