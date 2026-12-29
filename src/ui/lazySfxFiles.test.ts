import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assembleLazySfx, byFileName, lazySfxFiles, type LazySfxModule } from './lazySfxFiles';
import { CITY_CLIP_NAMES, GLASS_SHATTER_NAMES } from '../core/audio/city';
import { ALARM_CLIP_NAMES } from '../core/audio/carAlarm';
import { STEP_CLIP_NAMES } from '../core/audio/steps';
import { DOOR_CLIP_NAMES } from '../core/audio/doors';
import { SWING_DOOR_CLIP_NAMES } from '../core/audio/swingDoors';
import { BLAST_CLIP } from '../core/audio/blastDoors';
import { REPAIR_CLIP } from '../core/audio/repair';
import { BEACON_CLIP } from '../core/audio/beacon';
import { TRAM_CLIP } from '../core/audio/tram';
import { ARMOUR_JETS_LOOP_CLIP, ARMOUR_JUMP_CLIP_NAMES } from '../core/audio/armourJets';
import { SHELL_CLIP_NAMES } from '../core/audio/casings';
import { FIRE_CLIP } from '../core/audio/fire';
import { WIND_CLIP } from '../core/audio/wind';
import { ARMOUR_CHANGE_CLIP_NAMES } from '../core/audio/armourChange';
import { MINE_CLIP_NAMES } from '../core/audio/mines';
import { DRIVE_CLIP_NAMES, IDLE_CLIP_NAMES } from '../core/audio/drive';

/**
 * The lazy sounds main held when lazySfxFiles switched to per-file discovery
 * (#3721). New sounds register via `export const lazySfx` in their own
 * `*Audio.ts` file without editing this test; every baseline sound must remain.
 */
const BASELINE_NAMES = [
	'city_ambiance_loop',
	...CITY_CLIP_NAMES,
	...ALARM_CLIP_NAMES,
	...GLASS_SHATTER_NAMES,
	...STEP_CLIP_NAMES,
	...DOOR_CLIP_NAMES,
	...SWING_DOOR_CLIP_NAMES,
	BLAST_CLIP.name,
	REPAIR_CLIP.name,
	BEACON_CLIP.name,
	TRAM_CLIP.name,
	// The Cyclone armour's back jets on Earth (#3449): loaded on Earth.
	ARMOUR_JETS_LOOP_CLIP.name,
	...ARMOUR_JUMP_CLIP_NAMES,
	// The driven car's (#810): loaded only once you get in one.
	...DRIVE_CLIP_NAMES,
	...IDLE_CLIP_NAMES,
	// The fighter's landing gear (#1513, #1838): loaded only once a Veritech is in play.
	'landing_gear',
	// The fires on Earth (#3452): fetched at the first one near.
	FIRE_CLIP.name,
	// The sandstorm's wind on Earth (#3464): fetched once you near the edge.
	WIND_CLIP.name,
	// The Cyclone's armour change on Earth (#3447): loaded on Earth only.
	...ARMOUR_CHANGE_CLIP_NAMES,
	// The proximity mines on Earth (#3458): loaded on Earth only.
	...MINE_CLIP_NAMES,
	// The shop's purchase feedback (#2178): loaded when a run has the economy.
	'purchase_completed',
	'purchase_failed',
	// The GU-11's brass (#2310): loaded on the first frame in a city (on by default).
	...SHELL_CLIP_NAMES
] as const;

describe('lazySfxFiles (#570, #3721)', () => {
	it('names both codecs of every baseline sound main held before per-file discovery', () => {
		const files = lazySfxFiles();
		for (const name of BASELINE_NAMES) {
			expect(files[`${name}.ogg`], `${name}.ogg`).toMatch(/\.ogg$/);
			expect(files[`${name}.m4a`], `${name}.m4a`).toMatch(/\.m4a$/);
		}
	});

	it('matches every *Audio.ts module exporting lazySfx on disk', async () => {
		const diskFiles = readdirSync(__dirname)
			.filter((f) => f.endsWith('Audio.ts') && f !== 'engineAudio.ts')
			.sort();
		const loaded: Record<string, LazySfxModule> = {};
		for (const file of diskFiles) {
			const mod = (await import(pathToFileURL(join(__dirname, file)).href)) as LazySfxModule;
			if (mod.lazySfx) loaded[`./${file}`] = mod;
		}
		expect(lazySfxFiles()).toEqual(assembleLazySfx(loaded));
	});

	it('keys each built URL by the plain name the judge matches, leaving out a codec it lacks', () => {
		expect(
			byFileName({ door_1: { ogg: '/b/door_1-Ab12.ogg', aac: '/b/door_1-Cd34.m4a' } })
		).toEqual({ 'door_1.ogg': '/b/door_1-Ab12.ogg', 'door_1.m4a': '/b/door_1-Cd34.m4a' });
		expect(byFileName({ glass_shatter_1: { ogg: '/g.ogg', aac: null } })).toEqual({
			'glass_shatter_1.ogg': '/g.ogg'
		});
	});

	it('picks up a made-up sound from its own module and refuses duplicate clip names', () => {
		const assembled = assembleLazySfx({
			'./madeUpAudio.ts': {
				lazySfx: { made_up_ping: { ogg: '/b/made_up_ping.ogg', aac: '/b/made_up_ping.m4a' } }
			},
			'./silentAudio.ts': {}
		});
		expect(assembled).toEqual({
			'made_up_ping.ogg': '/b/made_up_ping.ogg',
			'made_up_ping.m4a': '/b/made_up_ping.m4a'
		});
		expect(() =>
			assembleLazySfx({
				'./aAudio.ts': { lazySfx: { dup: { ogg: '/a.ogg', aac: '/a.m4a' } } },
				'./bAudio.ts': { lazySfx: { dup: { ogg: '/b.ogg', aac: '/b.m4a' } } }
			})
		).toThrow(/lazySfx 'dup' is in both \.\/aAudio\.ts and \.\/bAudio\.ts/);
	});
});
