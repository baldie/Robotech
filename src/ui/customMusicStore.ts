/**
 * Local device persistence for player-supplied music (#3581, #3744).
 *
 * Uses IndexedDB on this device only:
 * - On Chromium (`showDirectoryPicker`), stores the `FileSystemDirectoryHandle`
 *   so zero audio data is copied for folder fills.
 * - For per-slot picks (#3744) and Firefox/Safari folder fallbacks, stores ONLY
 *   the chosen audio files as raw Blobs (never decoded to PCM), streamed back
 *   through object URLs.
 * - Stores only static `MusicMomentId` slot IDs (or `'1'`, never file names,
 *   paths or lengths) in `localStorage` solely to tell the player which rows
 *   were lost if the browser evicted IndexedDB data.
 *
 * Never throws; never blocks boot; nothing leaves the device.
 */
import { MUSIC_MOMENT_BY_ID, type MusicMomentId } from '../core/audio/customMusic';

export const CUSTOM_MUSIC_DB = 'robotech.customMusic';
export const CUSTOM_MUSIC_STORE = 'music';
export const CUSTOM_MUSIC_KEY = 'choice';
/**
 * Presence flag in localStorage (holds only static `MusicMomentId` names or `'1'`,
 * never file names, paths or lengths).
 */
export const CUSTOM_MUSIC_FLAG_KEY = 'robotech.customMusic';

export type PermissionStateLike = 'granted' | 'denied' | 'prompt';

export interface FileHandleLike {
	readonly kind: 'file';
	readonly name: string;
	getFile(): Promise<File>;
}

export interface DirectoryEntryLike {
	readonly kind: 'file' | 'directory';
	readonly name: string;
}

export interface DirectoryHandleLike {
	readonly kind: 'directory';
	readonly name: string;
	values(): AsyncIterable<FileHandleLike | DirectoryEntryLike>;
	queryPermission?(descriptor?: { mode?: 'read' }): Promise<PermissionStateLike>;
	requestPermission?(descriptor?: { mode?: 'read' }): Promise<PermissionStateLike>;
}

export interface StoredBlobTrack {
	readonly blob: Blob;
	readonly name: string;
}

export type StoredCustomMusic =
	| {
			readonly kind: 'directory';
			readonly handle: DirectoryHandleLike;
			/** Slot IDs matched when last scanned (never file names). */
			readonly matchedSlots?: readonly MusicMomentId[];
			/** Per-slot files picked by hand (#3744); always win over the folder. */
			readonly manual?: Readonly<Partial<Record<MusicMomentId, StoredBlobTrack>>>;
			/** Slots explicitly reset to the game's own track despite a folder match (#3744). */
			readonly cleared?: readonly MusicMomentId[];
	  }
	| {
			readonly kind: 'files';
			readonly files: Readonly<Partial<Record<MusicMomentId, StoredBlobTrack>>>;
			/** Per-slot files picked by hand (#3744); always win over folder-matched files. */
			readonly manual?: Readonly<Partial<Record<MusicMomentId, StoredBlobTrack>>>;
			/** Slots explicitly reset to the game's own track (#3744). */
			readonly cleared?: readonly MusicMomentId[];
	  };

export type SaveResult = 'ok' | 'quota' | 'unavailable';

export interface LoadedCustomMusic {
	readonly record: StoredCustomMusic | null;
	/** True when a prior selection existed in localStorage but IndexedDB is now empty. */
	readonly evicted: boolean;
	/** Static slot IDs that had custom picks before IndexedDB was evicted (never file names). */
	readonly evictedSlots?: readonly MusicMomentId[];
}

export interface CustomMusicStorage {
	load(): Promise<LoadedCustomMusic>;
	save(record: StoredCustomMusic): Promise<SaveResult>;
	clear(): Promise<void>;
}

type FlagStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function isMomentId(value: string): value is MusicMomentId {
	return Object.prototype.hasOwnProperty.call(MUSIC_MOMENT_BY_ID, value);
}

function slotIdsForRecord(record: StoredCustomMusic): MusicMomentId[] {
	const ids = new Set<MusicMomentId>();
	const cleared = new Set<MusicMomentId>(record.cleared ?? []);
	if (record.kind === 'directory') {
		for (const id of record.matchedSlots ?? []) {
			if (isMomentId(id) && !cleared.has(id)) ids.add(id);
		}
	} else {
		for (const id of Object.keys(record.files)) {
			if (isMomentId(id) && !cleared.has(id)) ids.add(id);
		}
	}
	for (const id of Object.keys(record.manual ?? {})) {
		if (isMomentId(id)) ids.add(id);
	}
	return [...ids];
}

function readFlag(store: FlagStore | null): { hadSelection: boolean; slots: MusicMomentId[] } {
	try {
		const raw = store?.getItem(CUSTOM_MUSIC_FLAG_KEY);
		if (!raw) return { hadSelection: false, slots: [] };
		if (raw === '1') return { hadSelection: true, slots: [] };
		const slots = raw
			.split(',')
			.map((s) => s.trim())
			.filter(isMomentId);
		return { hadSelection: slots.length > 0, slots };
	} catch {
		return { hadSelection: false, slots: [] };
	}
}

function writeFlag(store: FlagStore | null, slots: readonly MusicMomentId[] | null): void {
	try {
		if (slots === null) store?.removeItem(CUSTOM_MUSIC_FLAG_KEY);
		else store?.setItem(CUSTOM_MUSIC_FLAG_KEY, slots.length > 0 ? slots.join(',') : '1');
	} catch {
		// Private mode or blocked storage: selection still holds for this visit.
	}
}

function openDb(idb: IDBFactory): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = idb.open(CUSTOM_MUSIC_DB, 1);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(CUSTOM_MUSIC_STORE)) {
				db.createObjectStore(CUSTOM_MUSIC_STORE);
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error ?? new Error('idb open failed'));
		req.onblocked = () => reject(new Error('idb blocked'));
	});
}

function isQuotaError(error: unknown): boolean {
	if (!error || typeof error !== 'object') return false;
	const name = (error as { name?: unknown }).name;
	return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function isValidRecord(value: unknown): value is StoredCustomMusic {
	if (!value || typeof value !== 'object') return false;
	const kind = (value as { kind?: unknown }).kind;
	if (kind === 'directory') {
		const handle = (value as { handle?: unknown }).handle;
		return (
			!!handle &&
			typeof handle === 'object' &&
			typeof (handle as DirectoryHandleLike).values === 'function'
		);
	}
	if (kind === 'files') {
		const files = (value as { files?: unknown }).files;
		return !!files && typeof files === 'object';
	}
	return false;
}

/** Browser-backed IndexedDB storage; degrades gracefully when blocked or unavailable. */
export function createBrowserCustomMusicStorage(
	idb: IDBFactory | null = typeof indexedDB === 'undefined' ? null : indexedDB,
	flagStore: FlagStore | null = (() => {
		try {
			return typeof localStorage === 'undefined' ? null : localStorage;
		} catch {
			return null;
		}
	})()
): CustomMusicStorage {
	return {
		async load(): Promise<LoadedCustomMusic> {
			const { hadSelection, slots } = readFlag(flagStore);
			if (!idb)
				return {
					record: null,
					evicted: hadSelection,
					...(hadSelection && slots.length > 0 ? { evictedSlots: slots } : {})
				};
			let db: IDBDatabase | null = null;
			try {
				db = await openDb(idb);
				const raw = await new Promise<unknown>((resolve, reject) => {
					const tx = db!.transaction(CUSTOM_MUSIC_STORE, 'readonly');
					const req = tx.objectStore(CUSTOM_MUSIC_STORE).get(CUSTOM_MUSIC_KEY);
					req.onsuccess = () => resolve(req.result);
					req.onerror = () => reject(req.error ?? new Error('idb read failed'));
				});
				if (isValidRecord(raw)) return { record: raw, evicted: false };
				return {
					record: null,
					evicted: hadSelection,
					...(hadSelection && slots.length > 0 ? { evictedSlots: slots } : {})
				};
			} catch {
				return { record: null, evicted: false };
			} finally {
				db?.close();
			}
		},

		async save(record: StoredCustomMusic): Promise<SaveResult> {
			if (!idb) return 'unavailable';
			let db: IDBDatabase | null = null;
			try {
				db = await openDb(idb);
				await new Promise<void>((resolve, reject) => {
					const tx = db!.transaction(CUSTOM_MUSIC_STORE, 'readwrite');
					tx.objectStore(CUSTOM_MUSIC_STORE).put(record, CUSTOM_MUSIC_KEY);
					tx.oncomplete = () => resolve();
					tx.onerror = () => reject(tx.error ?? new Error('idb write failed'));
					tx.onabort = () => reject(tx.error ?? new Error('idb write aborted'));
				});
				writeFlag(flagStore, slotIdsForRecord(record));
				return 'ok';
			} catch (error) {
				if (isQuotaError(error)) return 'quota';
				return 'unavailable';
			} finally {
				db?.close();
			}
		},

		async clear(): Promise<void> {
			// Now, in case the page closes midway; and again at the end, since a save
			// still under way when this was called raises the flag as it finishes.
			writeFlag(flagStore, null);
			if (!idb) return;
			let db: IDBDatabase | null = null;
			try {
				db = await openDb(idb);
				await new Promise<void>((resolve) => {
					const tx = db!.transaction(CUSTOM_MUSIC_STORE, 'readwrite');
					tx.objectStore(CUSTOM_MUSIC_STORE).delete(CUSTOM_MUSIC_KEY);
					tx.oncomplete = () => resolve();
					tx.onerror = () => resolve();
					tx.onabort = () => resolve();
				});
			} catch {
				// Best-effort clear; never throw.
			} finally {
				writeFlag(flagStore, null);
				db?.close();
			}
		}
	};
}
