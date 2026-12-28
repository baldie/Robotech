/**
 * Local device persistence for player-supplied music (#3581).
 *
 * Uses IndexedDB on this device only:
 * - On Chromium (`showDirectoryPicker`), stores the `FileSystemDirectoryHandle`
 *   so zero audio data is copied.
 * - On Firefox, Safari and file-picker fallbacks, stores ONLY the matched audio
 *   files as raw Blobs (never decoded to PCM), streamed back through object URLs.
 * - Stores a 1-byte `'1'` sentinel in `localStorage` (no file names, paths or
 *   lengths) solely to tell the player when the browser evicted IndexedDB data.
 *
 * Never throws; never blocks boot; nothing leaves the device.
 */
import type { MusicMomentId } from '../core/audio/customMusic';

export const CUSTOM_MUSIC_DB = 'robotech.customMusic';
export const CUSTOM_MUSIC_STORE = 'music';
export const CUSTOM_MUSIC_KEY = 'choice';
/** 1-byte presence flag in localStorage (holds only `'1'`, never file names). */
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
	  }
	| {
			readonly kind: 'files';
			readonly files: Readonly<Partial<Record<MusicMomentId, StoredBlobTrack>>>;
	  };

export type SaveResult = 'ok' | 'quota' | 'unavailable';

export interface LoadedCustomMusic {
	readonly record: StoredCustomMusic | null;
	/** True when a prior selection existed (`flag === '1'`) but IndexedDB is now empty. */
	readonly evicted: boolean;
}

export interface CustomMusicStorage {
	load(): Promise<LoadedCustomMusic>;
	save(record: StoredCustomMusic): Promise<SaveResult>;
	clear(): Promise<void>;
}

type FlagStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function readFlag(store: FlagStore | null): boolean {
	try {
		return store?.getItem(CUSTOM_MUSIC_FLAG_KEY) === '1';
	} catch {
		return false;
	}
}

function writeFlag(store: FlagStore | null, active: boolean): void {
	try {
		if (active) store?.setItem(CUSTOM_MUSIC_FLAG_KEY, '1');
		else store?.removeItem(CUSTOM_MUSIC_FLAG_KEY);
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
			const hadSelection = readFlag(flagStore);
			if (!idb) return { record: null, evicted: hadSelection };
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
				return { record: null, evicted: hadSelection };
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
				writeFlag(flagStore, true);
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
			writeFlag(flagStore, false);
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
				writeFlag(flagStore, false);
				db?.close();
			}
		}
	};
}
