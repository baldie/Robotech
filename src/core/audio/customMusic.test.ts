import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	ACTIVE_MUSIC_MOMENTS,
	AUDIO_EXTENSIONS,
	CUSTOM_MUSIC_PUBLIC,
	MUSIC_MOMENTS,
	MUSIC_MOMENT_BY_ID,
	customMusicAbout,
	customMusicBadge,
	customMusicNoticeText,
	customMusicRows,
	customMusicShown,
	isAudioFileName,
	isSwapTrackFileName,
	matchMusicFiles,
	normalizeTrackFileName,
	normalizeTrackStem,
	type CustomMusicSnapshot,
	type MusicMomentId
} from './customMusic';

describe('customMusic catalog (#3581, #3713, #3719, #3744)', () => {
	it('holds all music moments in one list, with the wired slots active', () => {
		expect(MUSIC_MOMENTS.map((m) => m.id)).toEqual([
			'start',
			'disc',
			'cityIntruders',
			'waveComplete',
			'earthCalm',
			'earthStealth',
			'earthNewWave',
			'earthBattle',
			'earthDanger',
			'earthTriumph',
			'earthOpening',
			'earthRide',
			'earthHallucination',
			'credits'
		]);
		expect(ACTIVE_MUSIC_MOMENTS.map((m) => m.id)).toEqual([
			'start',
			'disc',
			'cityIntruders',
			'waveComplete',
			'earthCalm',
			'earthStealth',
			'earthNewWave',
			'earthBattle',
			'earthDanger',
			'earthTriumph',
			'earthHallucination'
		]);
		expect(ACTIVE_MUSIC_MOMENTS.map((m) => m.fileName)).toEqual([
			'game_music_start_loop',
			'idol_song',
			'city_music_intruders',
			'biome_wave_complete',
			'earth_music_calm_loop',
			'earth_music_stealth_loop',
			'earth_music_new_wave',
			'earth_music_battle_loop',
			'earth_music_danger_loop',
			'earth_music_triumph',
			'earth_music_invid_hallucination'
		]);
	});

	it("holds David's eight empty-slot placeholders letter for letter, and leaves the other slots empty (#3744)", () => {
		const expected: Readonly<Record<MusicMomentId, string>> = {
			earthDanger: 'Enemy Attack',
			earthNewWave: 'RobotechnoIogy',
			earthHallucination: 'The lnvid',
			earthStealth: 'Boobytrap',
			cityIntruders: 'Zentr\u00e6di',
			earthTriumph: 'CycIone',
			waveComplete: 'Eyecatch',
			earthCalm: 'Victory',
			earthBattle: '',
			start: '',
			disc: '',
			earthOpening: '',
			earthRide: '',
			credits: ''
		};

		for (const moment of MUSIC_MOMENTS) {
			expect(moment.placeholder, moment.id).toBe(expected[moment.id]);
		}

		// Guard the exact homoglyph / ligature characters so nobody "corrects" them.
		expect(MUSIC_MOMENT_BY_ID.earthNewWave.placeholder.charCodeAt(10)).toBe(0x49); // capital I
		expect(MUSIC_MOMENT_BY_ID.earthHallucination.placeholder.charCodeAt(4)).toBe(0x6c); // small l
		expect(MUSIC_MOMENT_BY_ID.cityIntruders.placeholder.charCodeAt(5)).toBe(0xe6); // æ
		expect(MUSIC_MOMENT_BY_ID.earthTriumph.placeholder.charCodeAt(3)).toBe(0x49); // capital I
	});

	it('is on for everyone in Settings (#3744)', () => {
		expect(CUSTOM_MUSIC_PUBLIC).toBe(true);
		expect(customMusicShown(false)).toBe(true);
		expect(customMusicShown(true)).toBe(true);
	});
});

describe('forgiving file name matching', () => {
	it('ignores capitals, spaces, dashes, underscores, leading track numbers, s_ and _loop', () => {
		const startVariants = [
			'game_music_start_loop.mp3',
			'game_music_start.mp3',
			's_game_music_start.mp3',
			'S_GAME_MUSIC_START_LOOP.OGG',
			'GAME-MUSIC-START-LOOP.OGG',
			'Game Music Start Loop.flac',
			'01 - Game Music Start Loop.m4a',
			'01 - s_game_music_start.m4a',
			'1. game_music_start_loop.wav',
			'02_game-music start_loop.opus',
			'03) GAME MUSIC START LOOP.aac',
			'1-02 - Game Music Start Loop.MP3',
			'12 Game Music Start Loop.webm'
		];
		const target = normalizeTrackStem('game_music_start_loop');
		for (const name of startVariants) {
			expect(normalizeTrackFileName(name), name).toBe(target);
		}

		const discVariants = [
			'idol_song.mp3',
			's_idol_song.mp3',
			'idol_song_loop.ogg',
			's_idol_song_loop.flac',
			'Idol Song.ogg',
			'01. Idol-Song.flac',
			'04 - IDOL_SONG.m4a',
			'2_idol song.wav'
		];
		const discTarget = normalizeTrackStem('idol_song');
		for (const name of discVariants) {
			expect(normalizeTrackFileName(name), name).toBe(discTarget);
		}
	});

	it('matches every #3719 moment with and without s_ and _loop', () => {
		const cases: readonly (readonly [MusicMomentId, string])[] = [
			['earthStealth', 'earth_music_stealth'],
			['earthNewWave', 'earth_music_new_wave'],
			['earthBattle', 'earth_music_battle'],
			['earthCalm', 'earth_music_calm'],
			['earthTriumph', 'earth_music_triumph'],
			['earthDanger', 'earth_music_danger'],
			['waveComplete', 'biome_wave_complete'],
			['cityIntruders', 'city_music_intruders']
		];
		for (const [id, bare] of cases) {
			for (const variant of [
				`${bare}.mp3`,
				`${bare}_loop.ogg`,
				`s_${bare}.wav`,
				`s_${bare}_loop.flac`,
				`S_${bare.toUpperCase()}.m4a`,
				`03 - s_${bare}.opus`
			]) {
				const matched = matchMusicFiles([{ name: variant }]);
				expect(matched[id]?.name, `${id} <- ${variant}`).toBe(variant);
			}
		}
	});

	it('lets the s_ swap-in win whenever both s_ and non-s_ files are present (#3719)', () => {
		expect(isSwapTrackFileName('s_earth_music_battle.mp3')).toBe(true);
		expect(isSwapTrackFileName('01 - S_earth_music_battle.ogg')).toBe(true);
		expect(isSwapTrackFileName('earth_music_battle_loop.mp3')).toBe(false);
		expect(isSwapTrackFileName('stealth_theme.mp3')).toBe(false);

		const matched = matchMusicFiles([
			{ name: 'earth_music_battle_loop.mp3', path: 'Music/earth_music_battle_loop.mp3' },
			{ name: 's_earth_music_battle.ogg', path: 'Music/sub/s_earth_music_battle.ogg' },
			{ name: 'biome_wave_complete.wav', path: 'Music/biome_wave_complete.wav' },
			{ name: 's_biome_wave_complete_loop.mp3', path: 'Music/s_biome_wave_complete_loop.mp3' }
		]);
		expect(matched.earthBattle?.name).toBe('s_earth_music_battle.ogg');
		expect(matched.waveComplete?.name).toBe('s_biome_wave_complete_loop.mp3');
	});

	it('does not erase a purely numeric name or a 4-digit year', () => {
		expect(normalizeTrackFileName('01.mp3')).toBe('01');
		expect(normalizeTrackFileName('1982_theme.mp3')).toBe('1982theme');
	});

	it('skips non-audio files and hidden dotfiles so they never shadow a song', () => {
		expect(isAudioFileName('idol_song.mp3')).toBe(true);
		expect(isAudioFileName('idol_song.flac')).toBe(true);
		expect(isAudioFileName('idol_song.ogg')).toBe(true);
		expect(isAudioFileName('idol_song.m4a')).toBe(true);
		expect(isAudioFileName('idol_song.wav')).toBe(true);
		expect(isAudioFileName('idol_song.opus')).toBe(true);
		expect(isAudioFileName('idol_song.unknown', 'audio/mpeg')).toBe(true);

		expect(isAudioFileName('idol_song.jpg')).toBe(false);
		expect(isAudioFileName('idol_song.txt')).toBe(false);
		expect(isAudioFileName('idol_song.lrc')).toBe(false);
		expect(isAudioFileName('._idol_song.mp3', 'audio/mpeg')).toBe(false);
		expect(isAudioFileName('.DS_Store')).toBe(false);
	});

	it('matches files deterministically and prefers shallower paths over nested subfolders', () => {
		const matched = matchMusicFiles([
			{ name: 'idol_song.jpg', type: 'image/jpeg', path: 'Music/idol_song.jpg' },
			{ name: '._idol_song.mp3', type: 'audio/mpeg', path: 'Music/._idol_song.mp3' },
			{ name: 'idol_song.mp3', path: 'Music/sub/idol_song.mp3' },
			{ name: '01 - Idol Song.ogg', path: 'Music/01 - Idol Song.ogg' },
			{ name: 'unrelated.mp3', path: 'Music/unrelated.mp3' }
		]);
		expect(matched.disc?.name).toBe('01 - Idol Song.ogg');
		expect(matched.start).toBeUndefined();
	});

	it('ignores s_* audio files for every supported extension in .gitignore (#3719)', () => {
		const gitignore = readFileSync(new URL('../../../.gitignore', import.meta.url), 'utf8');
		const lines = new Set(gitignore.split(/\r?\n/).map((line) => line.trim()));
		for (const ext of AUDIO_EXTENSIONS) {
			expect(lines.has(`s_*.${ext}`), `.gitignore missing s_*.${ext}`).toBe(true);
		}
	});
});

describe('Settings menu formatting', () => {
	const empty: CustomMusicSnapshot = {
		active: false,
		needsPermission: false,
		showPanel: false,
		slots: {},
		notice: 'none'
	};

	it('explains per-slot picking without listing internal file names (#3744)', () => {
		const about = customMusicAbout(empty);
		expect(about).toContain('any moment');
		expect(about).not.toContain('earth_music_danger_loop');
		expect(customMusicAbout({ ...empty, active: true })).toContain('Press any slot');
		expect(customMusicBadge(empty)).toBe('');
	});

	it('describes custom, folder, default, lost, missing, unplayable and pending permission slots', () => {
		const snapshot: CustomMusicSnapshot = {
			active: true,
			needsPermission: false,
			showPanel: true,
			slots: {
				start: {
					kind: 'custom',
					fileName: '01 - Game Music Start Loop.mp3',
					source: 'manual'
				},
				disc: { kind: 'unplayable', fileName: 'idol_song.mp3' },
				earthBattle: {
					kind: 'custom',
					fileName: 's_earth_music_battle.mp3',
					source: 'folder'
				},
				earthDanger: { kind: 'lost' }
			},
			notice: 'none'
		};
		expect(customMusicBadge(snapshot)).toBe(`2 of ${ACTIVE_MUSIC_MOMENTS.length}`);
		const rows = customMusicRows(snapshot);
		expect(rows).toHaveLength(ACTIVE_MUSIC_MOMENTS.length);
		expect(rows[0]).toEqual({
			id: 'start',
			label: 'Start of the game',
			placeholder: '',
			fileName: 'game_music_start_loop',
			status: 'Your file: 01 - Game Music Start Loop.mp3',
			trackName: '01 - Game Music Start Loop.mp3',
			isCustom: true,
			needsAttention: false,
			canReset: true
		});
		expect(rows[1]).toEqual({
			id: 'disc',
			label: "Idol's disc",
			placeholder: '',
			fileName: 'idol_song',
			status: "Couldn't play — pick again (game's track)",
			trackName: '',
			isCustom: false,
			needsAttention: true,
			canReset: true
		});
		expect(rows.find((r) => r.id === 'earthBattle')).toEqual({
			id: 'earthBattle',
			label: 'Battle',
			placeholder: '',
			fileName: 'earth_music_battle_loop',
			status: 'Folder: s_earth_music_battle.mp3',
			trackName: 's_earth_music_battle.mp3',
			isCustom: true,
			needsAttention: false,
			canReset: true
		});
		expect(rows.find((r) => r.id === 'earthDanger')).toEqual({
			id: 'earthDanger',
			label: 'Danger',
			placeholder: 'Enemy Attack',
			fileName: 'earth_music_danger_loop',
			status: "Saved song lost — pick again (game's track (silent))",
			trackName: '',
			isCustom: false,
			needsAttention: true,
			canReset: true
		});
		expect(rows.find((r) => r.id === 'earthHallucination')).toEqual({
			id: 'earthHallucination',
			label: 'Hallucination',
			placeholder: 'The lnvid',
			fileName: 'earth_music_invid_hallucination',
			status: "Game's track (silent)",
			trackName: '',
			isCustom: false,
			needsAttention: false,
			canReset: false
		});
	});

	it('provides plain messages for every notice', () => {
		expect(customMusicNoticeText('needsPermission')).toContain('Allow folder access');
		expect(customMusicNoticeText('storageCleared')).toContain('cleared');
		expect(customMusicNoticeText('padBlocked')).toContain('Click or tap');
		expect(customMusicNoticeText('none')).toBe('');
	});
});
