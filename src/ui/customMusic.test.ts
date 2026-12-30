import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCustomMusic } from './customMusic';
import {
	CUSTOM_MUSIC_FLAG_KEY,
	createBrowserCustomMusicStorage,
	type CustomMusicStorage,
	type DirectoryHandleLike,
	type FileHandleLike,
	type LoadedCustomMusic,
	type PermissionStateLike,
	type SaveResult,
	type StoredCustomMusic
} from './customMusicStore';
import { ACTIVE_MUSIC_MOMENTS, type MusicMomentId } from '../core/audio/customMusic';
import { resolveMusicPlayback } from '../core/audio/musicMoment';
import { describeCrash } from './crash/crashLog';
import { captureOptions } from './captureOptions';
import { EXPERIMENTS } from '../core/experiments';
import { createArcadeModel } from '../core/flight/arcade';
import { defaultTuning } from '../core/flight/model';
import { defaultGrazeTuning, type Graze } from '../core/collision/graze';
import { defaultMissionTuning } from '../core/mission/sequencer';
import {
	createLocalServer,
	createLoopback,
	createNetClient,
	type ClientMessage,
	type LocalSync,
	type ServerMessage
} from '../core/net';
import { createCassette, playDisc, takeDisc } from '../core/cassette/cassette';
import type { RunInput, RunRules } from '../core/run';

function fakeFile(name: string, bytes = 128, type = 'audio/mpeg'): File {
	return new File([new Uint8Array(bytes)], name, { type });
}

function fakeDirectory(
	name: string,
	files: Record<string, File | 'throws'>,
	permission: {
		query?: PermissionStateLike;
		request?: PermissionStateLike;
		valuesThrows?: Error;
	} = {}
): DirectoryHandleLike {
	let state: PermissionStateLike = permission.query ?? 'granted';
	return {
		kind: 'directory',
		name,
		async *values() {
			if (permission.valuesThrows) throw permission.valuesThrows;
			for (const [fileName, spec] of Object.entries(files)) {
				const entry: FileHandleLike = {
					kind: 'file',
					name: fileName,
					async getFile() {
						if (spec === 'throws') throw new DOMException('gone', 'NotFoundError');
						return spec;
					}
				};
				yield entry;
			}
		},
		async queryPermission() {
			return state;
		},
		async requestPermission() {
			state = permission.request ?? 'granted';
			return state;
		}
	};
}

function memoryStorage(
	initial: {
		record?: StoredCustomMusic | null;
		evicted?: boolean;
		evictedSlots?: readonly MusicMomentId[];
		saveResult?: SaveResult;
	} = {}
): CustomMusicStorage & { record: StoredCustomMusic | null; cleared: number } {
	const box = {
		record: initial.record ?? null,
		cleared: 0,
		async load(): Promise<LoadedCustomMusic> {
			return {
				record: box.record,
				evicted: initial.evicted ?? false,
				...(initial.evictedSlots ? { evictedSlots: initial.evictedSlots } : {})
			};
		},
		async save(record: StoredCustomMusic): Promise<SaveResult> {
			if ((initial.saveResult ?? 'ok') === 'ok') box.record = record;
			return initial.saveResult ?? 'ok';
		},
		async clear(): Promise<void> {
			box.record = null;
			box.cleared++;
		}
	};
	return box;
}

function urlStubs() {
	let seq = 0;
	const created: string[] = [];
	const revoked: string[] = [];
	return {
		created,
		revoked,
		createObjectURL: () => {
			const url = `blob:custom-${++seq}`;
			created.push(url);
			return url;
		},
		revokeObjectURL: (url: string) => {
			revoked.push(url);
		}
	};
}

describe('createCustomMusic (#3581)', () => {
	afterEach(() => vi.restoreAllMocks());

	it('picks a folder with one matching song: plays that song and leaves the other slot on the game track', async () => {
		const storage = memoryStorage();
		const urls = urlStubs();
		const dir = fakeDirectory('MyMusic', {
			'01 - Game Music Start Loop.mp3': fakeFile('01 - Game Music Start Loop.mp3'),
			'unrelated_podcast.mp3': fakeFile('unrelated_podcast.mp3'),
			'idol_song.jpg': fakeFile('idol_song.jpg', 64, 'image/jpeg')
		});
		const music = createCustomMusic({
			storage,
			showDirectoryPicker: async () => dir,
			...urls
		});

		expect(await music.pickDirectory()).toBe('picked');
		expect(music.urlFor('start')).toBe('blob:custom-1');
		expect(music.urlFor('disc')).toBeNull();
		expect(music.snapshot()).toEqual({
			active: true,
			hasFolder: true,
			needsPermission: false,
			showPanel: true,
			slots: {
				start: {
					kind: 'custom',
					fileName: '01 - Game Music Start Loop.mp3',
					source: 'folder'
				}
			},
			notice: 'none'
		});
		expect(storage.record?.kind).toBe('directory');
	});

	it('prefers s_ swap-in files over non-s_ files across the new Earth and wave moments (#3719)', async () => {
		const storage = memoryStorage();
		const urls = urlStubs();
		const dir = fakeDirectory('SwapMusic', {
			'earth_music_battle_loop.mp3': fakeFile('earth_music_battle_loop.mp3'),
			's_earth_music_battle.ogg': fakeFile('s_earth_music_battle.ogg', 128, 'audio/ogg'),
			's_biome_wave_complete.wav': fakeFile('s_biome_wave_complete.wav', 128, 'audio/wav'),
			'city_music_intruders_loop.mp3': fakeFile('city_music_intruders_loop.mp3')
		});
		const music = createCustomMusic({
			storage,
			showDirectoryPicker: async () => dir,
			...urls
		});

		expect(await music.pickDirectory()).toBe('picked');
		expect(music.urlFor('earthBattle')).not.toBeNull();
		expect(music.urlFor('waveComplete')).not.toBeNull();
		expect(music.urlFor('cityIntruders')).not.toBeNull();
		expect(music.snapshot().slots.earthBattle).toEqual({
			kind: 'custom',
			fileName: 's_earth_music_battle.ogg',
			source: 'folder'
		});
		expect(music.snapshot().slots.waveComplete).toEqual({
			kind: 'custom',
			fileName: 's_biome_wave_complete.wav',
			source: 'folder'
		});
		expect(music.snapshot().slots.cityIntruders).toEqual({
			kind: 'custom',
			fileName: 'city_music_intruders_loop.mp3',
			source: 'folder'
		});
	});

	it('handles picker cancel and falls back when showDirectoryPicker is absent or refused', async () => {
		const cancelled = createCustomMusic({
			storage: memoryStorage(),
			showDirectoryPicker: async () => {
				throw new DOMException('cancelled', 'AbortError');
			},
			...urlStubs()
		});
		expect(await cancelled.pickDirectory()).toBe('cancelled');
		expect(cancelled.snapshot().active).toBe(false);

		const absent = createCustomMusic({
			storage: memoryStorage(),
			showDirectoryPicker: null,
			...urlStubs()
		});
		expect(absent.hasDirectoryPicker).toBe(false);
		expect(await absent.pickDirectory()).toBe('fallback');

		const restricted = createCustomMusic({
			storage: memoryStorage(),
			showDirectoryPicker: async () => {
				throw new DOMException('blocked', 'SecurityError');
			},
			...urlStubs()
		});
		expect(await restricted.pickDirectory()).toBe('fallback');
	});

	it('persists matched files for Firefox/Safari via applyFiles and restores them after reload', async () => {
		const storage = memoryStorage();
		const urls1 = urlStubs();
		const first = createCustomMusic({ storage, showDirectoryPicker: null, ...urls1 });

		await first.applyFiles([
			fakeFile('unrelated_track.mp3', 9999),
			fakeFile('02. Idol Song.ogg', 512, 'audio/ogg')
		]);

		expect(first.urlFor('disc')).toBe('blob:custom-1');
		expect(first.urlFor('start')).toBeNull();
		// Only the matched track is stored in IndexedDB (never unrelated files in the folder).
		expect(storage.record?.kind).toBe('files');
		if (storage.record?.kind === 'files') {
			expect(Object.keys(storage.record.files)).toEqual(['disc']);
			expect(storage.record.files.disc?.name).toBe('02. Idol Song.ogg');
		}

		// Simulate a page reload against the same storage.
		const urls2 = urlStubs();
		const reloaded = createCustomMusic({ storage, showDirectoryPicker: null, ...urls2 });
		await reloaded.restore();
		expect(reloaded.urlFor('disc')).toBe('blob:custom-1');
		expect(reloaded.snapshot().slots.disc).toEqual({
			kind: 'custom',
			fileName: '02. Idol Song.ogg',
			source: 'folder'
		});
	});

	it('restores a directory handle needing permission after reload, and grants it in one press', async () => {
		const dir = fakeDirectory(
			'PhoneMusic',
			{ 'idol_song.m4a': fakeFile('idol_song.m4a', 256, 'audio/mp4') },
			{ query: 'prompt', request: 'granted' }
		);
		const storage = memoryStorage({
			record: { kind: 'directory', handle: dir, matchedSlots: ['disc'] }
		});
		const urls = urlStubs();
		const music = createCustomMusic({ storage, showDirectoryPicker: async () => dir, ...urls });

		await music.restore();
		expect(music.urlFor('disc')).toBeNull();
		expect(music.snapshot().needsPermission).toBe(true);
		expect(music.snapshot().notice).toBe('needsPermission');
		expect(music.snapshot().slots.disc).toEqual({ kind: 'needsPermission' });

		await music.allowAccess();
		expect(music.snapshot().needsPermission).toBe(false);
		expect(music.urlFor('disc')).toBe('blob:custom-1');
		expect(music.snapshot().slots.disc).toEqual({
			kind: 'custom',
			fileName: 'idol_song.m4a',
			source: 'folder'
		});
	});

	it('falls back cleanly on refused permission, deleted file, deleted folder, evicted storage and quota exceeded', async () => {
		// Refused permission on reload.
		const deniedDir = fakeDirectory('Music', {}, { query: 'denied' });
		const denied = createCustomMusic({
			storage: memoryStorage({ record: { kind: 'directory', handle: deniedDir } }),
			showDirectoryPicker: async () => deniedDir,
			...urlStubs()
		});
		await denied.restore();
		expect(denied.urlFor('start')).toBeNull();
		expect(denied.snapshot().notice).toBe('permissionDenied');

		// One file deleted from the folder while the other remains.
		const partialDir = fakeDirectory('Music', {
			'game_music_start_loop.mp3': fakeFile('game_music_start_loop.mp3'),
			'idol_song.mp3': 'throws'
		});
		const partial = createCustomMusic({
			storage: memoryStorage({
				record: { kind: 'directory', handle: partialDir, matchedSlots: ['start', 'disc'] }
			}),
			showDirectoryPicker: async () => partialDir,
			...urlStubs()
		});
		await partial.restore();
		expect(partial.urlFor('start')).toBe('blob:custom-1');
		expect(partial.urlFor('disc')).toBeNull();
		expect(partial.snapshot().slots.disc?.kind).toBe('missing');

		// Entire folder deleted on disk.
		const goneDir = fakeDirectory(
			'GoneFolder',
			{},
			{ valuesThrows: new DOMException('gone', 'NotFoundError') }
		);
		const gone = createCustomMusic({
			storage: memoryStorage({ record: { kind: 'directory', handle: goneDir } }),
			showDirectoryPicker: async () => goneDir,
			...urlStubs()
		});
		await gone.restore();
		expect(gone.snapshot().notice).toBe('folderMissing');
		expect(gone.snapshot().active).toBe(false);

		// Browser evicted IndexedDB storage across reloads.
		const evicted = createCustomMusic({
			storage: memoryStorage({ record: null, evicted: true }),
			showDirectoryPicker: null,
			...urlStubs()
		});
		await evicted.restore();
		expect(evicted.snapshot().notice).toBe('storageCleared');
		expect(evicted.snapshot().showPanel).toBe(true);

		// Quota exceeded: still plays for this visit and warns the player.
		const quota = createCustomMusic({
			storage: memoryStorage({ saveResult: 'quota' }),
			showDirectoryPicker: null,
			...urlStubs()
		});
		await quota.applyFiles([fakeFile('idol_song.mp3', 1024)]);
		expect(quota.urlFor('disc')).toBe('blob:custom-1');
		expect(quota.snapshot().notice).toBe('quotaExceeded');
	});

	it('falls back one slot on broken audio and brings game music back in one press', async () => {
		const storage = memoryStorage();
		const urls = urlStubs();
		const music = createCustomMusic({ storage, showDirectoryPicker: null, ...urls });

		await music.applyFiles([fakeFile('game_music_start_loop.mp3'), fakeFile('idol_song.mp3')]);
		expect(music.urlFor('start')).toBe('blob:custom-1');
		expect(music.urlFor('disc')).toBe('blob:custom-2');

		// Broken disc file falls back only the disc slot; start keeps playing.
		music.reportUnplayable('disc');
		expect(music.urlFor('disc')).toBeNull();
		expect(music.urlFor('start')).toBe('blob:custom-1');
		expect(urls.revoked).toContain('blob:custom-2');
		expect(music.snapshot().slots.disc).toEqual({
			kind: 'unplayable',
			fileName: 'idol_song.mp3',
			source: 'folder'
		});

		// One press resets everything and revokes remaining object URLs.
		await music.clear();
		expect(music.urlFor('start')).toBeNull();
		expect(music.urlFor('disc')).toBeNull();
		expect(urls.revoked).toContain('blob:custom-1');
		expect(storage.cleared).toBe(1);
		expect(music.snapshot()).toEqual({
			active: false,
			hasFolder: false,
			needsPermission: false,
			showPanel: false,
			slots: {},
			notice: 'none'
		});
	});

	it('moves the listeners off the old songs before their URLs are revoked, and before the save ends', async () => {
		const storage = memoryStorage();
		const urls = urlStubs();
		let playing: string | null = null;
		const music = createCustomMusic({
			storage,
			showDirectoryPicker: null,
			...urls,
			revokeObjectURL: (url) => {
				expect(url).not.toBe(playing);
				urls.revokeObjectURL(url);
			}
		});
		music.subscribe(() => (playing = music.urlFor('disc')));

		await music.applyFiles([fakeFile('idol_song.mp3')]);
		expect(playing).toBe('blob:custom-1');

		let finishSave = () => {};
		storage.save = () => new Promise((resolve) => (finishSave = () => resolve('ok')));
		const second = music.applyFiles([fakeFile('idol_song.ogg', 64, 'audio/ogg')]);
		// The save is still writing: the new song is on already, and the old one is let go.
		expect(playing).toBe('blob:custom-2');
		expect(urls.revoked).toEqual(['blob:custom-1']);
		finishSave();
		await second;
		expect(music.urlFor('disc')).toBe('blob:custom-2');

		music.reportUnplayable('disc');
		await music.clear();
		expect(playing).toBeNull();
		expect(urls.revoked).toEqual(['blob:custom-1', 'blob:custom-2']);
	});

	it('forgets the songs picked before when the next pick matches nothing or cannot be kept', async () => {
		for (const [saveResult, next] of [
			['ok', 'holiday.mp3'],
			['quota', 'idol_song.mp3']
		] as const) {
			const storage = memoryStorage({
				record: { kind: 'files', files: { disc: { blob: fakeFile('a'), name: 'idol_song.ogg' } } },
				saveResult
			});
			const music = createCustomMusic({ storage, showDirectoryPicker: null, ...urlStubs() });
			await music.restore();
			await music.applyFiles([fakeFile(next)]);
			expect(storage.record).toBeNull();

			const reloaded = createCustomMusic({ storage, showDirectoryPicker: null, ...urlStubs() });
			await reloaded.restore();
			expect(reloaded.urlFor('disc')).toBeNull();
		}
	});

	it('picks any file for one slot without matching its name, reloads, and plays only that slot (#3744)', async () => {
		const storage = memoryStorage();
		const first = createCustomMusic({ storage, showDirectoryPicker: null, ...urlStubs() });

		await first.pickSlotFile('earthDanger', fakeFile('my_favourite_track_07.mp3', 512));
		expect(first.urlFor('earthDanger')).toBe('blob:custom-1');
		for (const moment of ACTIVE_MUSIC_MOMENTS) {
			if (moment.id !== 'earthDanger') expect(first.urlFor(moment.id), moment.id).toBeNull();
		}

		// Reload against the same device storage: Danger plays from the picked file, others stay unchanged.
		const reloaded = createCustomMusic({ storage, showDirectoryPicker: null, ...urlStubs() });
		await reloaded.restore();

		const dangerPlan = resolveMusicPlayback({ loop: 'earthDanger', oneshot: null }, (id) =>
			reloaded.urlFor(id)
		);
		expect(dangerPlan).toEqual({
			momentId: 'earthDanger',
			url: 'blob:custom-1',
			loop: true,
			oneshotUnfilled: false
		});
		expect(reloaded.snapshot().slots.earthDanger).toEqual({
			kind: 'custom',
			fileName: 'my_favourite_track_07.mp3',
			source: 'manual'
		});

		for (const moment of ACTIVE_MUSIC_MOMENTS) {
			if (moment.id === 'earthDanger') continue;
			expect(reloaded.urlFor(moment.id), moment.id).toBeNull();
		}
		expect(
			resolveMusicPlayback({ loop: 'earthCalm', oneshot: null }, (id) => reloaded.urlFor(id))
		).toEqual({
			momentId: null,
			url: null,
			loop: true,
			oneshotUnfilled: false
		});
	});

	it('lets a hand-picked slot win over a folder in either order, and lets per-slot reset return it to game music (#3744)', async () => {
		const storage = memoryStorage();
		const dir = fakeDirectory('SwapMusic', {
			's_earth_music_danger.ogg': fakeFile('s_earth_music_danger.ogg', 128, 'audio/ogg'),
			's_earth_music_calm.ogg': fakeFile('s_earth_music_calm.ogg', 128, 'audio/ogg')
		});
		const music = createCustomMusic({
			storage,
			showDirectoryPicker: async () => dir,
			...urlStubs()
		});

		// Pick Danger by hand first, then pick the folder: hand pick still wins over folder's s_ file.
		await music.pickSlotFile('earthDanger', fakeFile('boss_custom.mp3'));
		expect(await music.pickDirectory()).toBe('picked');
		expect(music.snapshot().slots.earthDanger).toEqual({
			kind: 'custom',
			fileName: 'boss_custom.mp3',
			source: 'manual'
		});
		expect(music.snapshot().slots.earthCalm).toEqual({
			kind: 'custom',
			fileName: 's_earth_music_calm.ogg',
			source: 'folder'
		});

		// Resetting Danger returns it to the game's track (even though the folder has s_earth_music_danger),
		// while Calm stays on the folder's song across reload.
		await music.clearSlot('earthDanger');
		expect(music.urlFor('earthDanger')).toBeNull();
		expect(music.snapshot().slots.earthDanger).toBeUndefined();
		expect(music.urlFor('earthCalm')).not.toBeNull();

		const reloaded = createCustomMusic({
			storage,
			showDirectoryPicker: async () => dir,
			...urlStubs()
		});
		await reloaded.restore();
		expect(reloaded.urlFor('earthDanger')).toBeNull();
		expect(reloaded.urlFor('earthCalm')).not.toBeNull();
	});

	it('marks the lost slot rows and asks again when the browser evicts saved picks (#3744)', async () => {
		const storage = memoryStorage({
			record: null,
			evicted: true,
			evictedSlots: ['earthDanger', 'earthCalm']
		});
		const music = createCustomMusic({ storage, showDirectoryPicker: null, ...urlStubs() });
		await music.restore();

		expect(music.snapshot().notice).toBe('storageCleared');
		expect(music.snapshot().slots.earthDanger).toEqual({ kind: 'lost' });
		expect(music.snapshot().slots.earthCalm).toEqual({ kind: 'lost' });
		expect(music.snapshot().slots.earthBattle).toBeUndefined();

		// Picking a new file for Danger clears its lost state while Calm still asks.
		await music.pickSlotFile('earthDanger', fakeFile('restored_danger.mp3'));
		expect(music.snapshot().slots.earthDanger).toEqual({
			kind: 'custom',
			fileName: 'restored_danger.mp3',
			source: 'manual'
		});
		expect(music.snapshot().slots.earthCalm).toEqual({ kind: 'lost' });
	});

	it('never sends files, file names or lengths in any request, storage flag, crash report, capture or core state', async () => {
		const secretFileName = '01 - idol_song_SUPER_PRIVATE_7731.mp3';
		const secretStartName = 'game_music_start_loop_PRIVATE_9912.ogg';
		const secretLength = 4321;

		const fetchSpy = vi.fn();
		const beaconSpy = vi.fn();
		vi.stubGlobal('fetch', fetchSpy);
		vi.stubGlobal('navigator', { sendBeacon: beaconSpy });

		const localMap = new Map<string, string>();
		const fakeFlagStore = {
			getItem: (k: string) => localMap.get(k) ?? null,
			setItem: (k: string, v: string) => void localMap.set(k, v),
			removeItem: (k: string) => void localMap.delete(k)
		};
		// Verify browser storage flag never stores filenames or lengths.
		const browserStore = createBrowserCustomMusicStorage(null, fakeFlagStore);
		await browserStore.load();

		const storage = memoryStorage();
		const music = createCustomMusic({ storage, showDirectoryPicker: null, ...urlStubs() });
		await music.applyFiles([
			fakeFile(secretStartName, secretLength),
			fakeFile(secretFileName, secretLength)
		]);
		music.reportUnplayable('disc');
		await music.clear();

		// Zero outbound requests of any kind.
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(beaconSpy).not.toHaveBeenCalled();

		// localStorage sentinel never contains any file name or length.
		for (const [k, v] of localMap) {
			expect(k).toBe(CUSTOM_MUSIC_FLAG_KEY);
			expect(v).not.toContain('PRIVATE');
			expect(v).not.toContain(String(secretLength));
		}

		// Frame capture options contain no custom music data.
		const captureLine = captureOptions({
			link: '',
			registry: EXPERIMENTS,
			experiments: {},
			graphics: { search: '', lowPower: false, off: [] },
			startBiome: 'space'
		});
		expect(captureLine).not.toContain('PRIVATE');
		expect(captureLine).not.toContain('idol_song');

		// Crash entry built from an unrelated error carries no custom music data.
		const crash = describeCrash(new Error('unrelated'), {
			commit: 'dev',
			userAgent: 'test',
			screen: '1280x720@1',
			time: '2026-12-28T00:00:00.000Z'
		});
		expect(JSON.stringify(crash)).not.toContain('PRIVATE');

		// Core simulation and loopback network messages carry no file, file name or custom song length.
		const passThrough: Graze = (_, after) => ({ state: after, contact: null });
		const simRules: RunRules = {
			fly: createArcadeModel(defaultTuning),
			hull: { sealed: passThrough, open: passThrough },
			flight: { ...defaultTuning },
			graze: { ...defaultGrazeTuning },
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			intro: null,
			spawn: { position: { x: 0, y: 60, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }
		};
		const loopback = createLoopback(createLocalServer());
		const sent: (ClientMessage | LocalSync)[] = [];
		const received: ServerMessage[] = [];
		const tapped = {
			send: (msg: ClientMessage | LocalSync) => {
				if (msg.kind !== 'rules') sent.push(msg);
				loopback.send(msg);
			},
			onMessage: (cb: (msg: ServerMessage) => void) =>
				loopback.onMessage((msg) => {
					received.push(msg);
					cb(msg);
				}),
			close: () => loopback.close()
		};
		const client = createNetClient(tapped);
		let view = client.start({ from: 'deck', speed: 0, stages: [] }, simRules);
		const idleInput: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
			transform: () => false,
			transformDown: () => false,
			transformUp: () => false,
			battloid: () => false,
			fire: () => false,
			missile: () => false,
			exit: () => false,
			drop: () => false,
			skip: () => false,
			buy: () => false,
			ready: () => false
		};
		for (let i = 0; i < 5; i++) view = client.step(view, idleInput, simRules).run;
		client.close();

		const disc = playDisc(takeDisc(createCassette(), 0), 0, view.clock);
		const wireDump = JSON.stringify({ sent, received, disc });
		expect(sent.length).toBeGreaterThan(0);
		expect(received.length).toBeGreaterThan(0);
		expect(wireDump).not.toContain('PRIVATE');
		expect(wireDump).not.toContain('blob:');
		expect(wireDump).not.toContain(String(secretLength));

		vi.unstubAllGlobals();
	});
});
