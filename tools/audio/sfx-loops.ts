/**
 * The engine loops (#92), the intruder's (#145) and the battle ambience (#228): which master each is cut from and how;
 * and the one-shots (#168, the whoosh #228), silence trimmed (#1187). Shared by
 * tools/audio/encode-sfx.ts, which encodes them with ffmpeg, and by
 * sfx-loops.test.ts and sfx-loops.bake.test.ts, which check the committed loops.json and encoded files
 * against this arithmetic without ffmpeg.
 */
import { DOOR_CLIP_NAMES, DOOR_HEADROOM_DB } from '../../src/core/audio/doors';
import { SWING_DOOR_CLIP_NAMES } from '../../src/core/audio/swingDoors';
import { BLAST_CLIP, BLAST_HEADROOM_DB } from '../../src/core/audio/blastDoors';
import { OVERHEAT_CLIP_NAMES, OVERHEAT_HEADROOM_DB } from '../../src/core/audio/overheat';
import {
	EMPTY_MISSILES_CLIP,
	EMPTY_MISSILES_HEADROOM_DB
} from '../../src/core/audio/emptyMissiles';
import { SUIT_BUTTON_CLIP, SUIT_BUTTON_HEADROOM_DB } from '../../src/core/audio/suitButton';
import {
	DAMAGE_WARNING_CLIP,
	DAMAGE_WARNING_HEADROOM_DB
} from '../../src/core/audio/damageWarning';
import { REPAIR_CLIP } from '../../src/core/audio/repair';
import { BEACON_CLIP, BEACON_HEADROOM_DB } from '../../src/core/audio/beacon';
import { TRAM_CLIP } from '../../src/core/audio/tram';
import { STEP_CLIP_NAMES, STEP_UNTRIMMED } from '../../src/core/audio/steps';
import { BURNER_HEADROOM_DB } from '../../src/core/audio/engine';
import { CITY_CLIP_NAMES, CITY_HEADROOM_DB, GLASS_SHATTER_NAMES } from '../../src/core/audio/city';
import { FILM_CLIP_NAMES, type FilmClip } from '../../src/core/audio/film';
import { ALARM_CLIP_NAMES, type AlarmClip } from '../../src/core/audio/carAlarm';
import { FIRE_CLIP, FIRE_HEADROOM_DB } from '../../src/core/audio/fire';
import { EARTH_CELL_THROW_HEADROOM_DB } from '../../src/core/audio/earthCells';
import { WIND_CLIP, WIND_HEADROOM_DB } from '../../src/core/audio/wind';
import { AIRLOCK_TRIM } from '../../src/core/audio/raidShutter';
import {
	DRIVE_CLIP_NAMES,
	DRIVE_HEADROOM_DB,
	IDLE_CLIP_NAMES,
	IDLE_CLIPS
} from '../../src/core/audio/drive';
import { compress, crossfadeLoop, grainLoop, mono, type LimitOptions, type Pcm } from './loops';
import { TODAY_BEFORE_1187, type EncodeSettings } from './encode-settings';
import type { ManualTrim } from './trim';

/** Seconds of guard band either side of each loop; see withGuards. */
export const GUARD_S = 0.1;

export interface SfxLoop {
	readonly name: string;
	readonly master: string;
	readonly make: (pcm: Pcm) => Pcm;
	/**
	 * dB applied before encoding, for headroom against codec overshoot. The
	 * game must give it back in its gain constant, or the mix changes.
	 */
	readonly gainDb?: number;
	/** Its own encode settings over ENCODE_DEFAULT (tools/audio/encode-settings, #1187). */
	readonly encode?: Partial<EncodeSettings>;
}

export const SFX_LOOPS: readonly SfxLoop[] = [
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
		// Pouring Protoculture into the Cyclone's tank on Earth (#3457): David's
		// own 3.000 s, 48 kHz stereo, -35.1 LUFS, peak -14.4 dBFS, continuous at
		// both ends. Folded to mono (centred at the pilot's hands), then a
		// block-aligned crossfade hides the seam. core/audio/earthCells levels it.
		name: 'earth_pour_loop',
		master: 'earth_pour_loop.wav',
		make: (pcm) => {
			const one = mono(pcm);
			return crossfadeLoop(one, blockAlignedFade(one.channels[0]!.length, 0.3 * pcm.rate));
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

/** A sound played once, whole, as recorded: no loop, no guard bands. */
export interface SfxOneShot {
	readonly name: string;
	readonly master: string;
	/** dB applied before encoding, as SfxLoop's. */
	readonly gainDb?: number;
	/**
	 * Ship only this stretch of the master, seconds in: `from` to `to`, faded
	 * in over `fadeInS` and out over `fadeOutS`. The master is never edited
	 * (#850). It wins over the automatic trim.
	 */
	readonly trim?: ManualTrim;
	/**
	 * `false` ships the master whole, as it was before #1187: for a clip the
	 * game seeks into at a measured offset, or loops whole, where cutting its
	 * silence would move what it measured. Otherwise the silence at both ends
	 * is cut automatically (tools/audio/trim, #1187).
	 */
	readonly autoTrim?: false;
	/** Its own encode settings over ENCODE_DEFAULT (tools/audio/encode-settings, #1187). */
	readonly encode?: Partial<EncodeSettings>;
	/**
	 * A peak limiter after the gain (#993, tools/audio/loops limit): brings a
	 * click's peaks in so it plays louder inside the headroom every film use
	 * keeps (core/audio/film), rather than an exception.
	 */
	readonly limit?: LimitOptions;
}

/**
 * The disc's insert click (#993): up 14 dB into a -4 dBFS ceiling, its first
 * clack's spike brought in level with its second, the decay untouched. A
 * click is nearly all peak (21.7 dB from its peak to its loudness as
 * supplied); this takes about 4 dB off that, so it plays 4 LU louder inside
 * the headroom every film use keeps (core/audio/film FILM_USES.discInsert).
 * Limiting it to -20 LUFS inside that headroom took about 28 dB off its peaks
 * and flattened both clacks into one 0.1 s plateau: not a click any more.
 */
export const DISC_INSERT_LIMIT = {
	gainDb: 14,
	limit: { ceilingDb: -4, lookaheadS: 0.001, releaseS: 0.005 }
} as const satisfies Pick<SfxOneShot, 'gainDb' | 'limit'>;

export const SFX_ONESHOTS: readonly SfxOneShot[] = [
	// The catapult's kick (#168): 1.48 s, the shuttle's hit 30 ms in, peaking
	// at -2.3 dBFS, decayed by 1.3 s. Encoded as recorded, whole: the game
	// starts it CATAPULT_OFFSET in, measured on the master (#1187).
	{ name: 'catapult', master: 'catapult.wav', autoTrim: false },
	// The banking whoosh (#228): "Whoosh Fast Pass-By" by Qvantor (Freesound
	// 877978, CC0), 1.31 s, an airy rush left to right, loudest 0.2-0.4 s in,
	// peaking at -2.1 dBFS. Encoded as recorded.
	{ name: 'whoosh', master: 'whoosh.wav' },
	// The shield hit (#720): David's own shields_hit.wav, replacing #190's
	// placeholder. 0.69 s, 48 kHz stereo, true peak -2.4 dBFS. Encoded as supplied.
	{ name: 'shield_hit', master: 'shield_hit.wav' },
	// David's city destruction sounds (#225), his own files. Most reach full
	// scale, and AAC overshot concrete_damage to +1.5 dBFS, so each is
	// encoded CITY_HEADROOM_DB down; core/audio/city's levels are measured on
	// the files as shipped (that is, with this taken off).
	// David's five window shatters (#225): src/ui/glassAudio picks every
	// glass_*.ogg at build time. Encoded with the same headroom.
	...GLASS_SHATTER_NAMES.map((name) => ({
		name,
		master: `${name}.wav`,
		gainDb: -CITY_HEADROOM_DB
	})),
	// David's wood_splinter_1 to _3 (#3454), a timber house hit, are among them:
	// 1.28, 1.28 and 0.81 s, 48 kHz stereo, -10.1, -15.1 and -18.5 LUFS, true peaks
	// +0.3, +0.2 and -1.4 dBFS; at full level the first two decoded past full scale.
	...CITY_CLIP_NAMES.map((name) => ({
		name,
		master: `${name}.wav`,
		gainDb: -CITY_HEADROOM_DB
	})),
	// David's radar blip (#415), his own file: 1 s, peaking at -19.8 dBFS.
	// Encoded with the city's headroom, like #225's.
	{ name: 'radar_blip', master: 'radar_blip.wav', gainDb: -CITY_HEADROOM_DB },
	// David's footsteps on foot (#416): concrete and grass runs of steps, and
	// one on broken glass. Peaks -5.9 dBFS at most: encoded as supplied.
	// The indoor and metal runs (#1257) are time-stretched to the concrete's
	// cadence (core/audio/steps STEP_STRETCH), and the Earth wooden floor run
	// (`earth_footstep_wood_loop`, #3456: 3.08 s, 48 kHz stereo folded to mono,
	// five isolated steps, peak -11.9 dBFS) is sliced by times measured on its
	// master, so none of those three are trimmed.
	...STEP_CLIP_NAMES.map((name) => ({
		name,
		master: `${name}.wav`,
		...(STEP_UNTRIMMED.has(name) ? { autoTrim: false as const } : {})
	})),
	// David's door sounds for the shutters (#420), his own files: 1, 1 and 2 s,
	// door_3 peaking at -1.9 dBFS. Encoded with headroom, like #225's.
	...DOOR_CLIP_NAMES.map((name) => ({
		name,
		master: `${name}.wav`,
		gainDb: -DOOR_HEADROOM_DB
	})),
	// David's blast doors (#658, decision #610), his own file: 3 s, true peak
	// -0.9 dBFS. Encoded with the doors' headroom, whole: the game starts it
	// BLAST_DOORS.offsetS in, measured on the master (#1187).
	{
		name: BLAST_CLIP.name,
		master: `${BLAST_CLIP.name}.wav`,
		gainDb: -BLAST_HEADROOM_DB,
		autoTrim: false
	},
	// David's repair (#754), his own file: 3.28 s, 48 kHz stereo, true peak
	// -3.2 dBFS, near silent at both ends. Encoded as supplied; the game loops
	// it whole while the hold repairs (core/audio/repair), so it is never
	// trimmed: the loop's length is REPAIR_CLIP.seconds (#1187).
	{ name: REPAIR_CLIP.name, master: `${REPAIR_CLIP.name}.wav`, autoTrim: false },
	// David's gun overheat (#799, #3451), his own files: the barrel's overheat (2 s,
	// true peak +0.6 dBFS since its 2026-12-12 replacement, #1092), the trigger
	// pulled while it cools (0.49 s, true peak -0.6 dBFS), and Earth's gun
	// overheat (0.61 s, auto-trimmed to 0.32 s, -17.9 LUFS, true peak -0.8 dBFS;
	// at full level Vorbis decoded +0.15 dBFS past full scale). Encoded
	// OVERHEAT_HEADROOM_DB down; core/audio/overheat gives it back.
	...OVERHEAT_CLIP_NAMES.map((name) => ({
		name,
		master: `${name}.wav`,
		gainDb: -OVERHEAT_HEADROOM_DB
	})),
	// The disc going into the boombox (#881), supplied by David: 0.69 s, 48 kHz
	// stereo, peak -8 dBFS. Raised and limited (DISC_INSERT_LIMIT, #993); it
	// plays as a film clip (core/audio/film FILM_USES.discInsert), so it is
	// kept out of SFX_FILM's Ogg-to-AAC pass below.
	// AAC 96k decoded it +0.9 dBFS past full scale (#1221): its AAC stays at
	// today's 160k.
	{
		name: 'boombox_disc_insert',
		master: 'boombox_disc_insert.wav',
		...DISC_INSERT_LIMIT,
		encode: { aacKbps: TODAY_BEFORE_1187.aacKbps }
	},
	// David's airlock close (#850 C), supplied by him: 4.08 s, 48 kHz stereo,
	// true peak -0.9 dBFS. A pressure rush, then the clang 1.88 s in, then the
	// hiss dying away by about 3.4 s. The raid shutter slams shut in RAID.shutMs
	// (0.65 s), so only AIRLOCK_TRIM ships: from a slam's length before the
	// clang, so it lands as the shutter hits the bottom, to the tail's end. It
	// plays as a film clip (core/audio/film FILM_USES.shutterSlam), so it is
	// kept out of SFX_FILM's Ogg-to-AAC pass below.
	{ name: 'airlock_close', master: 'airlock_close.wav', trim: AIRLOCK_TRIM },
	// David's lift arrival chime (#867), supplied by him: 2 s, 48 kHz stereo,
	// true peak -2.8 dBFS, silent after about 1.3 s. Encoded as supplied; it
	// plays as a film clip (core/audio/film FILM_USES.liftChime), so it is kept
	// out of SFX_FILM's Ogg-to-AAC pass below.
	{ name: 'elevator_has_arrived', master: 'elevator_has_arrived.wav' },
	// David's tram chime (#1016), supplied by him: 5 s, 48 kHz stereo, -33.1
	// LUFS, peak -17.6 dBFS. Encoded as supplied; it plays as a film clip
	// (core/audio/film FILM_USES.tramChime), so it is kept out of SFX_FILM's
	// Ogg-to-AAC pass below.
	{ name: 'arrival_and_departure_chime', master: 'arrival_and_departure_chime.wav' },
	// David's targeting beacon (#927), his own file: 3.4 s, 48 kHz stereo, peak
	// -0.5 dBFS, near silent at both ends. Encoded BEACON_HEADROOM_DB down; the
	// game loops it whole from the beacon (core/audio/beacon), so it is never
	// trimmed (#1187).
	{
		name: BEACON_CLIP.name,
		master: `${BEACON_CLIP.name}.wav`,
		gainDb: -BEACON_HEADROOM_DB,
		autoTrim: false
	},
	// David's out-of-missiles click (#989), his own file: 1 s, 48 kHz stereo,
	// -23 LUFS, true peak -0.4 dBFS. Encoded EMPTY_MISSILES_HEADROOM_DB down;
	// core/audio/emptyMissiles gives it back.
	{
		name: EMPTY_MISSILES_CLIP.name,
		master: `${EMPTY_MISSILES_CLIP.name}.wav`,
		gainDb: -EMPTY_MISSILES_HEADROOM_DB
	},
	// David's suit radar button (#1158), his own file: 1 s, 48 kHz stereo,
	// -23.4 LUFS, true peak -2.7 dBFS. Encoded SUIT_BUTTON_HEADROOM_DB down;
	// core/audio/suitButton gives it back.
	{
		name: SUIT_BUTTON_CLIP.name,
		master: `${SUIT_BUTTON_CLIP.name}.wav`,
		gainDb: -SUIT_BUTTON_HEADROOM_DB
	},
	// zentradi_chatter.wav (#1257), David's chatter cut to six call-outs (11.79 s,
	// -13.6 LUFS), is no longer shipped (#1588): it stays as a master, the source
	// zentradi_chatter_low and Miriya's voice were made from, so it has no entry
	// and no .ogg or .m4a.
	// Miriya's voice (#1462, card #1568: B): a pitch-shifted copy of
	// zentradi_chatter.wav, made with ffmpeg's rubberband (channels together,
	// pitch quality), 11.79 s like it so CHATTER_TAKES seek into the same call-outs,
	// brought back to its -13.6 LUFS through a -4 dBFS limiter: peak -4.0 dBFS.
	// +5 semitones, the formants raised 3 of them (a lighter speaker). Never
	// trimmed, for the seeks.
	{ name: 'zentradi_chatter_miriya_b', master: 'zentradi_chatter_miriya_b.wav', autoTrim: false },
	// David's damage warning (#1269): six one-second pulses, 6 s, -4.4 LUFS, true
	// peak +0.2 dBFS, no silence to trim. Encoded DAMAGE_WARNING_HEADROOM_DB down;
	// core/audio/damageWarning gives it back.
	{
		name: DAMAGE_WARNING_CLIP.name,
		master: `${DAMAGE_WARNING_CLIP.name}.wav`,
		gainDb: -DAMAGE_WARNING_HEADROOM_DB
	},
	// David's car sounds for drivable cars (#810), ElevenLabs, his 2026-12-12
	// files, all 48 kHz stereo, 0.6 to 3 s, -5.5 to -30.2 LUFS as supplied,
	// several at full scale (car_door_slam, car_ignition_2, the fails and the
	// scrapes; bus_air_brakes, not used: no bus drives). Each is encoded
	// DRIVE_HEADROOM_DB down; core/audio/drive gives it back and evens their levels.
	...DRIVE_CLIP_NAMES.map((name) => ({
		name,
		master: `${name}.wav`,
		gainDb: -DRIVE_HEADROOM_DB
	})),
	// David's landing_gear (#1513), replaced 2026-12-16 by his new_landing_gear.wav
	// (#1838): the fighter's gear swinging down or up, one clip for both. 48 kHz
	// stereo, 2.0 s, the master peaking at full scale (-17.5 LUFS), so it is
	// encoded 3 dB down for codec headroom; core/audio/gear sets its level.
	{ name: 'landing_gear', master: 'landing_gear.wav', gainDb: -3 },
	// The default Zentradi chatter (#1588): zentradi_chatter.wav pitched -2 semitones
	// with the formants -1.5 (two rubberband passes), a gentle -3 dB high shelf at
	// 3 kHz (spectral centroid -11.5%), then 3.3 dB up through a -4 dBFS limiter
	// to the old -13.6 LUFS. 11.79 s, the call-outs at the same times (envelope lag
	// 4 ms). Never trimmed, for CHATTER_TAKES' seeks. Miriya keeps her _b.
	{ name: 'zentradi_chatter_low', master: 'zentradi_chatter_low.wav', autoTrim: false },
	// David's shop purchase success chime (#2178): 1.080 s one-shot, encoded 3 dB down for codec headroom.
	{ name: 'purchase_completed', master: 'purchase_completed.wav', gainDb: -3 },
	// David's shop insufficient-Protoculture cue (#2178): 0.350 s one-shot (auto-trimmed from 1.000 s), peak -1.3 dBFS.
	{ name: 'purchase_failed', master: 'purchase_failed.wav' },
	// David's hangar lift (#2419), supplied by him: 8 s, 48 kHz stereo, true
	// peak -0.9 dBFS; auto-trimmed to 7.385 s (from 0.075 s). The motor winds up,
	// runs, and stops on a clunk 5.1 s in, then rings out. It plays as a film clip
	// (core/audio/film FILM_USES.hangarLift) as the U.N. Spacy hangar's deck
	// leaves a stop, both ways, so it is kept out of SFX_FILM's Ogg-to-AAC pass.
	{ name: 'hangar_lift', master: 'hangar_lift.wav' },
	// David's GU-11 brass clatters (#2310, #2327): 3 s masters, 48 kHz stereo, auto-trimmed to
	// 1.87 s (shells_1, peak -5.4 dBFS) and 2.01 s (shells_2, peak -11.9 dBFS); core/audio/casings levels them.
	{ name: 'shells_1', master: 'shells_1.wav' },
	{ name: 'shells_2', master: 'shells_2.wav' },
	// David's Cyclone armour-off sound on Earth (#3447): 1.718 s master (44.1 kHz,
	// identical stereo channels folded to mono), auto-trimmed to 1.693 s (from 0.025 s),
	// -21.8 LUFS (mono Ogg), true peak -7.9 dBFS (AAC -7.85 dBFS); core/audio/armourChange levels it.
	{ name: 'earth_armour_off', master: 'earth_armour_off.wav' },
	// David's Earth Protoculture canister & droplet sounds (#3457): all 48 kHz
	// stereo WAV masters. Pickup and both throws fold to mono automatically;
	// throw_2 peaks at 0.0 dBFS so it takes 3 dB of codec headroom; droplets has
	// a stray 10 ms pop at 0.990 s after 200 ms of silence, so it trims at 0.78 s.
	// core/audio/earthCells levels and routes every clip.
	{ name: 'earth_canister_pickup', master: 'earth_canister_pickup.wav' },
	{
		name: 'earth_droplets',
		master: 'earth_droplets.wav',
		trim: { from: 0, to: 0.78, fadeInS: 0.001, fadeOutS: 0.04 }
	},
	{ name: 'earth_canister_throw_1', master: 'earth_canister_throw_1.wav' },
	{
		name: 'earth_canister_throw_2',
		master: 'earth_canister_throw_2.wav',
		gainDb: -EARTH_CELL_THROW_HEADROOM_DB
	},
	{ name: 'earth_canister_crack_1', master: 'earth_canister_crack_1.wav' },
	{ name: 'earth_canister_crack_2', master: 'earth_canister_crack_2.wav' },
	// David's proximity mine plant thunk on Earth (#3458): 1.480 s master (48 kHz
	// stereo), auto-trimmed to 0.465 s (0.030-0.495 s), -33.8 LUFS (Ogg), true
	// peak -9.92 dBFS (AAC -9.90 dBFS); core/audio/mines levels it.
	{ name: 'earth_mine_plant', master: 'earth_mine_plant.wav' },
	// David's proximity mine arming click on Earth (#3458): 0.486 s master (48 kHz
	// stereo), shipped whole, -11.4 LUFS (Ogg), true peak -6.92 dBFS (AAC -3.09 dBFS);
	// core/audio/mines levels and places it.
	{ name: 'earth_mine_arm', master: 'earth_mine_arm.wav' },
	// David's Earth wooden door sounds (#3456): 48 kHz stereo masters, auto-trimmed to
	// 0.890 s (earth_door_open, 1.000 s master, peak -4.8 dBFS) and 0.685 s
	// (earth_door_close, 0.8065 s master, peak -7.4 dBFS); core/audio/swingDoors levels them.
	...SWING_DOOR_CLIP_NAMES.map((name) => ({ name, master: `${name}.wav` }))
	// `npm run audio:add` registers new one-shots above this line (#1187).
];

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
