/**
 * Manages player-supplied local music (#3581, #3744): picking a single file for
 * any moment slot, picking a folder to quick-fill by name (with hand-picked
 * slots always winning), persisting across reloads via IndexedDB, streaming via
 * object URLs (never decoding whole songs to memory), live fallback on
 * missing/unplayable/lost files, and per-slot or one-press return to the game's
 * own score.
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
	/** Picks a single audio file for one moment slot (#3744); always wins over folder fills. */
	pickSlotFile(id: MusicMomentId, file: File | PickedFileLike): Promise<void>;
	/** Returns one slot to the game's own music (#3744), leaving other slots alone. */
	clearSlot(id: MusicMomentId): Promise<void>;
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

interface ManualEntry {
	readonly blob: Blob;
	readonly name: string;
	url: string | null;
	unplayable: boolean;
}

interface FolderTrackEntry {
	readonly name?: string;
	url: string | null;
	status: 'custom' | 'missing' | 'unplayable';
}

type FolderSource =
	| { readonly kind: 'none' }
	| {
			readonly kind: 'directory';
			readonly handle: DirectoryHandleLike;
			expectedSlots: readonly MusicMomentId[];
			permission: 'granted' | 'prompt' | 'denied';
	  }
	| {
			readonly kind: 'files';
			readonly files: Map<MusicMomentId, StoredBlobTrack>;
	  };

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
	const activeUrls = new Map<MusicMomentId, string>();
	const manualTracks = new Map<MusicMomentId, ManualEntry>();
	const folderTracks = new Map<MusicMomentId, FolderTrackEntry>();
	const clearedFolderSlots = new Set<MusicMomentId>();
	const lostSlots = new Set<MusicMomentId>();
	let folderSource: FolderSource = { kind: 'none' };

	let state: CustomMusicSnapshot = {
		active: false,
		hasFolder: false,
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

	function revoke(url: string) {
		try {
			revokeObjectURL(url);
		} catch {
			// Never fail on URL cleanup.
		}
	}

	function collectFolderUrls(): string[] {
		const out: string[] = [];
		for (const entry of folderTracks.values()) {
			if (entry.url) out.push(entry.url);
		}
		return out;
	}

	function collectAllUrls(): string[] {
		const out = collectFolderUrls();
		for (const entry of manualTracks.values()) {
			if (entry.url) out.push(entry.url);
		}
		return out;
	}

	function buildRecord(): StoredCustomMusic | null {
		const manualObj: Partial<Record<MusicMomentId, StoredBlobTrack>> = {};
		let hasManual = false;
		for (const [id, entry] of manualTracks) {
			manualObj[id] = { blob: entry.blob, name: entry.name };
			hasManual = true;
		}
		const cleared = [...clearedFolderSlots];
		const extras = {
			...(hasManual ? { manual: manualObj } : {}),
			...(cleared.length > 0 ? { cleared } : {})
		};

		if (folderSource.kind === 'directory' && folderSource.permission !== 'denied') {
			return {
				kind: 'directory',
				handle: folderSource.handle,
				matchedSlots: folderSource.expectedSlots,
				...extras
			};
		}
		if (folderSource.kind === 'files' && folderSource.files.size > 0) {
			const filesObj: Partial<Record<MusicMomentId, StoredBlobTrack>> = {};
			for (const [id, track] of folderSource.files) filesObj[id] = track;
			return {
				kind: 'files',
				files: filesObj,
				...extras
			};
		}
		if (hasManual) {
			return {
				kind: 'files',
				files: {},
				manual: manualObj
			};
		}
		return null;
	}

	/**
	 * Recomputes effective URLs and snapshot from manual picks + folder fills,
	 * notifies listeners so `<audio>` elements move off replaced URLs first,
	 * then revokes any `deadUrls`.
	 */
	function commit(notice: CustomMusicNotice, showPanel: boolean, deadUrls: readonly string[] = []) {
		const nextUrls = new Map<MusicMomentId, string>();
		const nextSlots: Partial<Record<MusicMomentId, SlotStatus>> = {};

		const promptSlots =
			folderSource.kind === 'directory' && folderSource.permission === 'prompt'
				? folderSource.expectedSlots
				: null;
		let waitingFolderSlots = 0;

		for (const moment of ACTIVE_MUSIC_MOMENTS) {
			const manual = manualTracks.get(moment.id);
			if (manual) {
				if (manual.unplayable || !manual.url) {
					nextSlots[moment.id] = {
						kind: 'unplayable',
						fileName: manual.name,
						source: 'manual'
					};
				} else {
					nextUrls.set(moment.id, manual.url);
					nextSlots[moment.id] = {
						kind: 'custom',
						fileName: manual.name,
						source: 'manual'
					};
				}
				continue;
			}

			if (!clearedFolderSlots.has(moment.id)) {
				if (promptSlots && promptSlots.includes(moment.id)) {
					nextSlots[moment.id] = { kind: 'needsPermission' };
					waitingFolderSlots++;
					continue;
				}
				const folder = folderTracks.get(moment.id);
				if (folder) {
					if (folder.status === 'custom' && folder.url) {
						nextUrls.set(moment.id, folder.url);
						nextSlots[moment.id] = {
							kind: 'custom',
							fileName: folder.name ?? '',
							source: 'folder'
						};
					} else if (folder.status === 'missing') {
						nextSlots[moment.id] = {
							kind: 'missing',
							...(folder.name ? { fileName: folder.name } : {})
						};
					} else {
						nextSlots[moment.id] = {
							kind: 'unplayable',
							...(folder.name ? { fileName: folder.name } : {}),
							source: 'folder'
						};
					}
					continue;
				}
			}

			if (lostSlots.has(moment.id)) {
				nextSlots[moment.id] = { kind: 'lost' };
			}
		}

		const needsPermission =
			promptSlots !== null && (waitingFolderSlots > 0 || promptSlots.length === 0);
		const hasFolder =
			(folderSource.kind === 'directory' && folderSource.permission !== 'denied') ||
			(folderSource.kind === 'files' && folderSource.files.size > 0);
		const active =
			manualTracks.size > 0 ||
			folderTracks.size > 0 ||
			needsPermission ||
			(folderSource.kind === 'directory' && folderSource.permission === 'granted') ||
			notice === 'noMatches';

		activeUrls.clear();
		for (const [id, url] of nextUrls) activeUrls.set(id, url);

		state = {
			active,
			hasFolder,
			needsPermission,
			showPanel,
			slots: nextSlots,
			notice
		};
		emit();
		for (const url of deadUrls) revoke(url);
	}

	/**
	 * Keeps the choice for the next visit. One that cannot be kept takes the
	 * earlier one with it, or that would be back after a reload.
	 */
	async function persist(record: StoredCustomMusic | null, gen: number) {
		if (!record) {
			await storage.clear();
			return;
		}
		const saved = await storage.save(record);
		if (gen !== generation || saved === 'ok') return;
		await storage.clear();
		if (gen !== generation) return;
		if (saved === 'quota' && activeUrls.size > 0) {
			state = { ...state, notice: 'quotaExceeded' };
			emit();
		}
	}

	async function scanDirectory(
		handle: DirectoryHandleLike,
		expectedSlots: readonly MusicMomentId[],
		gen: number,
		keep: boolean,
		preserveCleared: boolean,
		extraDead: readonly string[] = []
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
			const dead = [...extraDead, ...collectFolderUrls()];
			folderTracks.clear();
			folderSource = { kind: 'none' };
			commit(isNotFoundError(error) ? 'folderMissing' : 'permissionDenied', true, dead);
			return;
		}
		if (gen !== generation) return;

		if (!preserveCleared) clearedFolderSlots.clear();

		const matched = matchMusicFiles(entries, ACTIVE_MUSIC_MOMENTS);
		const nextFolderTracks = new Map<MusicMomentId, FolderTrackEntry>();
		const matchedIds: MusicMomentId[] = [];
		const createdNow: string[] = [];

		for (const moment of ACTIVE_MUSIC_MOMENTS) {
			const candidate = matched[moment.id];
			if (!candidate) {
				if (
					expectedSlots.includes(moment.id) &&
					!manualTracks.has(moment.id) &&
					!clearedFolderSlots.has(moment.id)
				) {
					nextFolderTracks.set(moment.id, { url: null, status: 'missing' });
				}
				continue;
			}
			// Hand-picked or explicitly cleared slots keep their state; still record the match
			// so expectedSlots accurately reflects what the folder provides.
			if (manualTracks.has(moment.id) || clearedFolderSlots.has(moment.id)) {
				matchedIds.push(moment.id);
				continue;
			}
			try {
				const file = await candidate.handle.getFile();
				if (gen !== generation) {
					for (const url of createdNow) revoke(url);
					return;
				}
				const url = createObjectURL(file);
				createdNow.push(url);
				nextFolderTracks.set(moment.id, { name: candidate.name, url, status: 'custom' });
				matchedIds.push(moment.id);
				lostSlots.delete(moment.id);
			} catch {
				// File vanished or became unreadable between listing and opening: fall back that slot only.
				nextFolderTracks.set(moment.id, {
					name: candidate.name,
					url: null,
					status: 'missing'
				});
			}
		}
		if (gen !== generation) {
			for (const url of createdNow) revoke(url);
			return;
		}

		const dead = [...extraDead, ...collectFolderUrls()];
		folderTracks.clear();
		for (const [id, entry] of nextFolderTracks) folderTracks.set(id, entry);
		folderSource = {
			kind: 'directory',
			handle,
			expectedSlots: matchedIds,
			permission: 'granted'
		};

		commit(matchedIds.length === 0 ? 'noMatches' : 'none', true, dead);
		if (keep) await persist(buildRecord(), gen);
	}

	return {
		hasDirectoryPicker: showDirectoryPicker !== null,

		snapshot: () => state,

		urlFor: (id) => activeUrls.get(id) ?? null,

		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},

		async restore() {
			const gen = ++generation;
			const { record, evicted, evictedSlots } = await storage.load();
			if (gen !== generation) return;

			if (!record) {
				if (evicted) {
					for (const id of evictedSlots ?? []) lostSlots.add(id);
					commit('storageCleared', true);
				}
				return;
			}

			// Query directory permission before mutating state so a concurrent user action
			// that bumps `generation` during the await never has its URLs or tracks touched.
			let dirPerm: 'granted' | 'denied' | 'prompt' = 'granted';
			if (record.kind === 'directory' && typeof record.handle.queryPermission === 'function') {
				try {
					dirPerm = await record.handle.queryPermission({ mode: 'read' });
				} catch {
					dirPerm = 'denied';
				}
				if (gen !== generation) return;
			}

			const dead = collectAllUrls();
			manualTracks.clear();
			folderTracks.clear();
			clearedFolderSlots.clear();
			lostSlots.clear();
			folderSource = { kind: 'none' };

			for (const id of record.cleared ?? []) clearedFolderSlots.add(id);

			// Restore hand-picked slots first: they work immediately with no directory permission.
			if (record.manual) {
				for (const moment of ACTIVE_MUSIC_MOMENTS) {
					const entry = record.manual[moment.id];
					if (!entry) continue;
					if (!entry.blob) {
						lostSlots.add(moment.id);
						continue;
					}
					try {
						const url = createObjectURL(entry.blob);
						manualTracks.set(moment.id, {
							blob: entry.blob,
							name: entry.name,
							url,
							unplayable: false
						});
					} catch {
						manualTracks.set(moment.id, {
							blob: entry.blob,
							name: entry.name,
							url: null,
							unplayable: true
						});
					}
				}
			}

			if (record.kind === 'directory') {
				const expected = record.matchedSlots ?? [];
				if (dirPerm === 'granted') {
					await scanDirectory(record.handle, expected, gen, false, true, dead);
					return;
				}
				if (dirPerm === 'prompt') {
					folderSource = {
						kind: 'directory',
						handle: record.handle,
						expectedSlots: expected,
						permission: 'prompt'
					};
					const needsFolder =
						expected.length === 0 ||
						expected.some((id) => !manualTracks.has(id) && !clearedFolderSlots.has(id));
					commit(needsFolder ? 'needsPermission' : 'none', true, dead);
					return;
				}
				// Permission denied: folder falls back cleanly while manual picks still play.
				folderSource = {
					kind: 'directory',
					handle: record.handle,
					expectedSlots: expected,
					permission: 'denied'
				};
				commit('permissionDenied', true, dead);
				return;
			}

			// Stored blob files (Firefox / Safari / file picker fallback / manual-only saves).
			const restoredFolderFiles = new Map<MusicMomentId, StoredBlobTrack>();
			for (const moment of ACTIVE_MUSIC_MOMENTS) {
				if (clearedFolderSlots.has(moment.id)) continue;
				const entry = record.files[moment.id];
				if (!entry) continue;
				if (!entry.blob) {
					if (!manualTracks.has(moment.id)) lostSlots.add(moment.id);
					continue;
				}
				restoredFolderFiles.set(moment.id, entry);
				if (manualTracks.has(moment.id)) continue;
				try {
					const url = createObjectURL(entry.blob);
					folderTracks.set(moment.id, { name: entry.name, url, status: 'custom' });
				} catch {
					folderTracks.set(moment.id, { name: entry.name, url: null, status: 'unplayable' });
				}
			}
			folderSource =
				restoredFolderFiles.size > 0
					? { kind: 'files', files: restoredFolderFiles }
					: { kind: 'none' };

			const anyLoaded = manualTracks.size > 0 || folderTracks.size > 0;
			commit(anyLoaded ? 'none' : lostSlots.size > 0 ? 'storageCleared' : 'noMatches', true, dead);
		},

		async pickSlotFile(id, rawFile) {
			const gen = ++generation;
			const blob = rawFile instanceof Blob ? rawFile : (rawFile.blob ?? new Blob());
			const dead: string[] = [];
			const prevManual = manualTracks.get(id);
			if (prevManual?.url) dead.push(prevManual.url);
			// Hand pick supersedes any folder track for this slot, so its URL is no longer needed.
			const prevFolder = folderTracks.get(id);
			if (prevFolder?.url) {
				dead.push(prevFolder.url);
				folderTracks.delete(id);
			}
			lostSlots.delete(id);
			clearedFolderSlots.delete(id);

			try {
				const url = createObjectURL(blob);
				manualTracks.set(id, { blob, name: rawFile.name, url, unplayable: false });
			} catch {
				manualTracks.set(id, { blob, name: rawFile.name, url: null, unplayable: true });
			}

			const nextNotice: CustomMusicNotice = state.needsPermission ? 'needsPermission' : 'none';
			commit(nextNotice, true, dead);
			await persist(buildRecord(), gen);
		},

		async clearSlot(id) {
			const gen = ++generation;
			const dead: string[] = [];
			const prevManual = manualTracks.get(id);
			if (prevManual) {
				if (prevManual.url) dead.push(prevManual.url);
				manualTracks.delete(id);
			}
			const prevFolder = folderTracks.get(id);
			if (prevFolder) {
				if (prevFolder.url) dead.push(prevFolder.url);
				folderTracks.delete(id);
			}
			if (folderSource.kind === 'files') {
				folderSource.files.delete(id);
				if (folderSource.files.size === 0) folderSource = { kind: 'none' };
			} else if (folderSource.kind === 'directory') {
				clearedFolderSlots.add(id);
			}
			lostSlots.delete(id);

			const stillWaitingDir =
				folderSource.kind === 'directory' &&
				folderSource.permission === 'prompt' &&
				folderSource.expectedSlots.some(
					(slotId) => !manualTracks.has(slotId) && !clearedFolderSlots.has(slotId)
				);
			const nextNotice: CustomMusicNotice = stillWaitingDir
				? 'needsPermission'
				: state.notice === 'storageCleared' && lostSlots.size > 0
					? 'storageCleared'
					: 'none';
			commit(nextNotice, state.showPanel, dead);
			await persist(buildRecord(), gen);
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
			await scanDirectory(handle, [], gen, true, false);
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
			const dead = collectFolderUrls();
			folderTracks.clear();
			clearedFolderSlots.clear();
			const toStore = new Map<MusicMomentId, StoredBlobTrack>();

			let matchedCount = 0;
			for (const moment of ACTIVE_MUSIC_MOMENTS) {
				const picked = matched[moment.id];
				if (!picked) continue;
				matchedCount++;
				// Hand-picked slots always win over folder fills (#3744).
				if (manualTracks.has(moment.id)) continue;
				try {
					const url = createObjectURL(picked.blob);
					folderTracks.set(moment.id, { name: picked.name, url, status: 'custom' });
					toStore.set(moment.id, { blob: picked.blob, name: picked.name });
					lostSlots.delete(moment.id);
				} catch {
					folderTracks.set(moment.id, { name: picked.name, url: null, status: 'unplayable' });
				}
			}

			folderSource = toStore.size > 0 ? { kind: 'files', files: toStore } : { kind: 'none' };
			commit(matchedCount === 0 ? 'noMatches' : 'none', true, dead);
			await persist(buildRecord(), gen);
		},

		async allowAccess() {
			if (folderSource.kind !== 'directory') return;
			const handle = folderSource.handle;
			const expected = folderSource.expectedSlots;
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
				folderSource = {
					kind: 'directory',
					handle,
					expectedSlots: expected,
					permission: 'denied'
				};
				commit('permissionDenied', true);
				return;
			}
			await scanDirectory(handle, expected, gen, true, true);
		},

		reportUnplayable(id) {
			const manual = manualTracks.get(id);
			if (manual && !manual.unplayable && manual.url) {
				const broken = manual.url;
				manual.url = null;
				manual.unplayable = true;
				commit(state.notice, state.showPanel, [broken]);
				return;
			}
			const folder = folderTracks.get(id);
			if (folder && folder.status === 'custom' && folder.url) {
				const broken = folder.url;
				folder.url = null;
				folder.status = 'unplayable';
				commit(state.notice, state.showPanel, [broken]);
			}
		},

		setNotice(notice) {
			if (state.notice === notice) return;
			state = {
				...state,
				notice
			};
			emit();
		},

		async clear() {
			generation++;
			const dead = collectAllUrls();
			manualTracks.clear();
			folderTracks.clear();
			clearedFolderSlots.clear();
			lostSlots.clear();
			folderSource = { kind: 'none' };
			commit('none', false, dead);
			await storage.clear();
		}
	};
}
