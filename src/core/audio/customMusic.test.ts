import { describe, expect, it } from 'vitest';
import {
	ACTIVE_MUSIC_MOMENTS,
	CUSTOM_MUSIC_PUBLIC,
	MUSIC_MOMENTS,
	customMusicAbout,
	customMusicBadge,
	customMusicNoticeText,
	customMusicRows,
	customMusicShown,
	isAudioFileName,
	matchMusicFiles,
	normalizeTrackFileName,
	normalizeTrackStem,
	type CustomMusicSnapshot
} from './customMusic';

describe('customMusic catalog (#3581)', () => {
	it('holds all music moments in one list, with wired slots active', () => {
		expect(MUSIC_MOMENTS.map((m) => m.id)).toEqual([
			'start',
			'disc',
			'earthOpening',
			'earthRide',
			'earthFight',
			'earthHallucination',
			'credits'
		]);
		expect(ACTIVE_MUSIC_MOMENTS.map((m) => m.id)).toEqual(['start', 'disc', 'earthHallucination']);
		expect(ACTIVE_MUSIC_MOMENTS.map((m) => m.fileName)).toEqual([
			'game_music_start_loop',
			'idol_song',
			'earth_music_invid_hallucination'
		]);
	});

	it('keeps the option off locked devices while using working names', () => {
		expect(CUSTOM_MUSIC_PUBLIC).toBe(false);
		expect(customMusicShown(false)).toBe(false);
		expect(customMusicShown(true)).toBe(true);
	});
});

describe('forgiving file name matching', () => {
	it('ignores capitals, spaces, dashes, underscores, leading track numbers and extensions', () => {
		const startVariants = [
			'game_music_start_loop.mp3',
			'GAME-MUSIC-START-LOOP.OGG',
			'Game Music Start Loop.flac',
			'01 - Game Music Start Loop.m4a',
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
});

describe('Settings menu formatting', () => {
	const empty: CustomMusicSnapshot = {
		active: false,
		needsPermission: false,
		showPanel: false,
		slots: {},
		notice: 'none'
	};

	it('lists the expected file names in the helper line before picking', () => {
		expect(customMusicAbout(empty)).toContain('game_music_start_loop');
		expect(customMusicAbout(empty)).toContain('idol_song');
		expect(customMusicAbout(empty)).toContain('earth_music_invid_hallucination');
		expect(customMusicBadge(empty)).toBe('');
	});

	it('describes custom, default, missing, unplayable and pending permission slots', () => {
		const snapshot: CustomMusicSnapshot = {
			active: true,
			needsPermission: false,
			showPanel: true,
			slots: {
				start: { kind: 'custom', fileName: '01 - Game Music Start Loop.mp3' },
				disc: { kind: 'unplayable', fileName: 'idol_song.mp3' }
			},
			notice: 'none'
		};
		expect(customMusicBadge(snapshot)).toBe('1 of 3');
		expect(customMusicRows(snapshot)).toEqual([
			{
				id: 'start',
				label: 'Start of the game',
				fileName: 'game_music_start_loop',
				status: 'Your file: 01 - Game Music Start Loop.mp3',
				isCustom: true
			},
			{
				id: 'disc',
				label: "Idol's disc",
				fileName: 'idol_song',
				status: "Couldn't play — game's track",
				isCustom: false
			},
			{
				id: 'earthHallucination',
				label: 'Flowers of Life',
				fileName: 'earth_music_invid_hallucination',
				status: "Game's track (silent for now)",
				isCustom: false
			}
		]);
	});

	it('provides plain messages for every notice', () => {
		expect(customMusicNoticeText('needsPermission')).toContain('Allow folder access');
		expect(customMusicNoticeText('storageCleared')).toContain('cleared');
		expect(customMusicNoticeText('padBlocked')).toContain('Click or tap');
		expect(customMusicNoticeText('none')).toBe('');
	});
});
