/**
 * The engine loops (#92), the intruder's (#145) and the battle ambience (#228): which master each is cut from and how;
 * and the one-shots (#168, the whoosh #228), silence trimmed (#1187). Shared by
 * tools/audio/encode-sfx.ts, which encodes them with ffmpeg, and by
 * sfx-loops.test.ts and sfx-loops.bake.test.ts, which check the committed loops.json and encoded files
 * against this arithmetic without ffmpeg.
 *
 * One-shot entries live in their own files under `tools/audio/sfx/*.sfx.ts`
 * (#3721, following #1805 B) and are gathered here so new sound PRs stop
 * conflicting on this file. New loops may also register via a `loops` export in
 * a `tools/audio/sfx/*.sfx.ts` file.
 */
import { fileURLToPath } from 'node:url';
import { TRAM_CLIP } from '../../src/core/audio/tram';
import { BURNER_HEADROOM_DB } from '../../src/core/audio/engine';
import { CITY_HEADROOM_DB } from '../../src/core/audio/city';
import { FILM_CLIP_NAMES, type FilmClip } from '../../src/core/audio/film';
import { ALARM_CLIP_NAMES, type AlarmClip } from '../../src/core/audio/carAlarm';
import { FIRE_CLIP, FIRE_HEADROOM_DB } from '../../src/core/audio/fire';
import { WIND_CLIP, WIND_HEADROOM_DB } from '../../src/core/audio/wind';
import { DRIVE_HEADROOM_DB, IDLE_CLIP_NAMES, IDLE_CLIPS } from '../../src/core/audio/drive';
import { compress, crossfadeLoop, grainLoop, mono, type Pcm } from './loops';
import { TODAY_BEFORE_1187 } from './encode-settings';
import {
	assembleLoops,
	assembleOneShots,
	loadSfxEntries,
	type SfxEntryFile,
	type SfxLoop,
	type SfxOneShot
} from './sfxEntry';

export {
	assembleLoops,
	assembleOneShots,
	DISC_INSERT_LIMIT,
	loadSfxEntries,
	SFX_ENTRY_SUFFIX,
	type SfxEntryFile,
	type SfxLoop,
	type SfxOneShot
} from './sfxEntry';

/** Seconds of guard band either side of each loop; see withGuards. */
export const GUARD_S = 0.1;

/** Where per-sound `*.sfx.ts` registration files live (#3721). */
export const SFX_ENTRIES_DIR = fileURLToPath(new URL('./sfx/', import.meta.url));

const BASE_SFX_LOOPS: readonly SfxLoop[] = [
	{
		// Steady roar all the way through; a quarter-second crossfade hides the seam.
		name: 'jet_engine_loop',
		master: 'jet_engine.wav',
		make: (pcm) => crossfadeLoop(pcm, Math.round(0.25 * pcm.rate))
	},
	{
		// A one-shot: ignition, ~0.55 s of full burn from 0.30 s, then a long
		// decay. The loop is grains of the full-burn stretch only.
		name: 'afterburner_loop',
		master: 'afterburner.wav',
		// Near full scale already; Vorbis overshot to +0.5 dBFS (#117).
		gainDb: -BURNER_HEADROOM_DB,
		make: (pcm) =>
			grainLoop(pcm, {
				from: Math.round(0.3 * pcm.rate),
				to: Math.round(0.86 * pcm.rate),
				grain: 2 * Math.round(0.1 * pcm.rate),
				hops: 20,
				seed: 92
			})
	},
	{
		// The intruder's flight (#145): a steady 3 s drone, looped like the jet.
		// It is dark (little above 2 kHz), so codec noise alone at the seam reads
		// as a click: unaligned, Vorbis scored 6. A loop of whole codec blocks
		// takes Vorbis to 0.3. AAC's rate control makes its seam a matter of
		// luck (0.5 to 8.6 over nearby lengths); 0.3 s scores 0.5, and the
		// encode step fails if a different ffmpeg moves it past MAX_SEAM.
		// At C's AAC 96k its seam scored 5.7, so its AAC stays at today's 160k
		// (#1221); Vorbis q2 is clean.
		name: 'meltrandi_flight_loop',
		master: 'meltrandi_flight.wav',
		encode: { aacKbps: TODAY_BEFORE_1187.aacKbps },
		make: (pcm) => crossfadeLoop(pcm, blockAlignedFade(pcm.channels[0]!.length, 0.3 * pcm.rate))
	},
	{
		// The distant battle (#228): "Multiple Explosions/Fireworks Noisy" by
		// Rudmer_Rotteveel (Freesound 334040, CC0), 52 s of fireworks at many
		// distances over a far-off highway's hiss. As recorded it swings 20 LU and
		// one pop reaches full scale, so its loudest moments are compressed (no
		// make-up gain): -30.4 LUFS becomes about -37.7, its peak -5.8 dBFS. It is
		// folded to mono first (#228 review): a distant bed needs no width, and
		// mono halves the decoded buffer. Then the whole recording loops, a long
		// crossfade hiding the seam in the hiss.
		// Vorbis q2's seam scored 2.1 (#1221), so its Vorbis stays at today's
		// q5; AAC 96k is clean.
		name: 'battle_ambience_loop',
		master: 'battle_ambience.wav',
		encode: { vorbisQ: TODAY_BEFORE_1187.vorbisQ },
		make: (pcm) => {
			const quiet = compress(mono(pcm), AMBIENCE_COMPRESSION);
			return crossfadeLoop(quiet, blockAlignedFade(quiet.channels[0]!.length, 2 * pcm.rate));
		}
	},
	{
		// The city's bed (#225): David's own 30 s street ambience, -27.3 LUFS and
		// peaking at -12 dBFS as supplied, so it needs no levelling. Folded to
		// mono like the battle (a bed needs no width; half the decoded memory),
		// then a 2 s crossfade hides the seam in the hum.
		name: 'city_ambiance_loop',
		master: 'city_ambiance_loop.wav',
		make: (pcm) => {
			const bed = mono(pcm);
			return crossfadeLoop(bed, blockAlignedFade(bed.channels[0]!.length, 2 * pcm.rate));
		}
	},
	{
		// The tram moving (#1016): David's own 4 s of a monorail running, 48 kHz
		// stereo, -23.3 LUFS, peak -8.9 dBFS, going at both ends (about -19 dB RMS
		// over each last 50 ms), so it loops like the jet: a block-aligned
		// crossfade hides the seam. core/audio/tram plays it from each train,
		// its level and pitch following the train's speed.
		name: TRAM_CLIP.name,
		master: 'monorail_movement.wav',
		make: (pcm) => crossfadeLoop(pcm, blockAlignedFade(pcm.channels[0]!.length, 0.3 * pcm.rate))
	},
	// David's idle loops for drivable cars (#810), his own files: car_idling
	// (10 s, -32.1 LUFS, peak -19.2 dBFS) and truck_idling (6 s, -21.2 LUFS,
	// peak -8.2 dBFS), a steady engine throughout. A block-aligned crossfade
	// hides the seam, as the tram's; core/audio/drive plays one from the
	// driven car, its level and pitch following the car's speed.
	...IDLE_CLIP_NAMES.map((name): SfxLoop => ({
		name,
		master: `${IDLE_CLIPS[name].master}.wav`,
		gainDb: -DRIVE_HEADROOM_DB,
		make: (pcm) => crossfadeLoop(pcm, blockAlignedFade(pcm.channels[0]!.length, 0.5 * pcm.rate))
	})),
	{
		// The fire on Earth (#3452): David's own 15.08 s, 48 kHz stereo, a low
		// roar with a crackle over it, even all through (loudness range 0.9 LU),
		// -10.8 LUFS, true peak +1.1 dBFS, going at both ends. Folded to mono, as
		// a fire is a point panned in the game, then a crossfade hides the seam.
		// core/audio/fire plays it from each fire near the ear.
		name: FIRE_CLIP.name,
		master: 'fire_crackle_loop.wav',
		gainDb: -FIRE_HEADROOM_DB,
		make: (pcm) => {
			const one = mono(pcm);
			return crossfadeLoop(one, blockAlignedFade(one.channels[0]!.length, 0.5 * pcm.rate));
		}
	},
	{
		// The sandstorm's wind on Earth (#3464): David's own 8.00 s, 48 kHz
		// stereo (wide, correlation 0.52), -11.3 LUFS, LRA 0.9 LU, true peak
		// +0.1 dBFS, steady all through with a ~2 dB dip at the ends. Kept in
		// stereo so the storm closes in from every side; a 1 s block-aligned
		// crossfade blends both ends evenly into a 7.00 s seamless loop, 6 dB
		// down for codec headroom. core/audio/wind sets its level from stormWind.
		name: WIND_CLIP.name,
		master: 'earth_storm_loop.wav',
		gainDb: -WIND_HEADROOM_DB,
		make: (pcm) => crossfadeLoop(pcm, blockAlignedFade(pcm.channels[0]!.length, 1.0 * pcm.rate))
	},
	// David's two car alarms (#430, his verdict D on #470), his own files:
	// 2.25 s each, the alarm already going at the first sample and still going
	// at the last, 48 kHz stereo near full scale. See ALARM_LOOPS.
	...ALARM_CLIP_NAMES.map((name): SfxLoop => ({
		name,
		master: `${name}.wav`,
		gainDb: -CITY_HEADROOM_DB,
		make: (pcm) => alarmLoop(pcm, ALARM_LOOPS[name])
	}))
];

/**
 * Where each car alarm loops (#430). Neither file is a seamless loop as
 * supplied: each is a steady warble (alarm 1 about every 0.27 s, alarm 2 a
 * rising chirp about every 0.205 s), so the loop is a whole number of those
 * cycles, `blocks` codec blocks long (1.899 s, seven of alarm 1's; 1.835 s,
 * nine of alarm 2's), the lengths at which the sound's spectrum best matches
 * itself, measured frame by frame. The file runs `fade` past that, and the
 * overhang is crossfaded into the start: short, as the waveform repeats only
 * loosely and a long fade of two cycles out of step would phase.
 */
export const ALARM_LOOPS: Readonly<Record<AlarmClip, { blocks: number; fadeS: number }>> = {
	car_alarm_1: { blocks: 89, fadeS: 0.06 },
	car_alarm_2: { blocks: 86, fadeS: 0.06 }
};

/**
 * One car alarm's loop: folded to mono (a car is a point, panned in the game;
 * half the decoded memory), cut to `blocks` codec blocks plus the fade, the
 * fade crossfaded into the start. The loop is whole codec blocks, as
 * blockAlignedFade's, so both codecs code the seam alike.
 */
export function alarmLoop(pcm: Pcm, { blocks, fadeS }: { blocks: number; fadeS: number }): Pcm {
	const one = mono(pcm);
	const fade = Math.round(fadeS * pcm.rate);
	const length = blocks * CODEC_BLOCK;
	const x = one.channels[0]!;
	if (length + fade > x.length)
		throw new Error(`alarm loop ${length}+${fade} past ${x.length} frames`);
	return crossfadeLoop({ rate: pcm.rate, channels: [x.slice(0, length + fade)] }, fade);
}

/** How the battle recording is levelled before it loops (#228). Taste call (taste:audio). */
export const AMBIENCE_COMPRESSION = {
	thresholdDb: -30,
	ratio: 4,
	attackS: 0.005,
	releaseS: 0.3
} as const;

const ENTRY_FILES: Readonly<Record<string, SfxEntryFile>> = await loadSfxEntries(SFX_ENTRIES_DIR);

/** The per-sound `*.sfx.ts` files on disk, by file name. */
export const SFX_ENTRY_FILES: readonly string[] = Object.keys(ENTRY_FILES);

export const SFX_LOOPS: readonly SfxLoop[] = assembleLoops(BASE_SFX_LOOPS, ENTRY_FILES);

export const SFX_ONESHOTS: readonly SfxOneShot[] = assembleOneShots(ENTRY_FILES);

/**
 * David's film clips (#310), supplied as Ogg Vorbis: each `<name>.ogg` is its
 * own master and ships as it is, never re-encoded (a second Vorbis pass would
 * only lose quality). encode-sfx.ts encodes the AAC copy from it, `<name>.m4a`,
 * for Safari and iOS, at FILM_AAC_BITRATE: the masters are about 112 kb/s,
 * so more would only spend bytes. A film clip supplied as a WAV (#881's disc
 * insert, #850's airlock close, #867's lift chime) is a one-shot instead: both
 * its codecs are encoded from the WAV.
 */
export const SFX_FILM: readonly FilmClip[] = FILM_CLIP_NAMES.filter(
	(name) => !SFX_ONESHOTS.some((shot) => shot.name === name)
);
export const FILM_AAC_BITRATE = '128k';

/** Vorbis's long-block hop and AAC's frame: both 1024 samples. */
export const CODEC_BLOCK = 1024;

/**
 * The crossfade nearest `fade` frames, rounded up, that leaves a loop of whole
 * CODEC_BLOCKs. The guard bands repeat the loop's ends, so the encoder then
 * sees the same samples in the same block positions either side of the seam,
 * codes them alike, and the decoded wrap is as continuous as the source.
 */
export function blockAlignedFade(frames: number, fade: number): number {
	return frames - CODEC_BLOCK * Math.floor((frames - fade) / CODEC_BLOCK);
}

/** The two encodings every loop ships in, as src/ui/engineAudio.ts loads them. */
export const SFX_EXTENSIONS = ['ogg', 'm4a'] as const;
