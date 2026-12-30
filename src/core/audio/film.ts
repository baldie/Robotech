/**
 * David's film sound effects (#310): ten clips he took from The Super Dimension
 * Fortress Macross: Do You Remember Love? (1984), credited in CREDITS.md, and
 * where each one plays, placed by its name as he asked. Engine-free;
 * src/ui/filmAudio.ts plays what this says, on the engine's bus, so the Sound
 * mute (#293) and the hidden-tab suspend cover every one.
 *
 * Taste call (taste:audio): every level below is a guess, cheap to change.
 * David chose the sounds and their places; the levels are ours.
 * `?film=off` silences all ten and `?film=<dB>` trims them (debug and the
 * audio check, never the way to play).
 *
 * David's cleaner effects (#728) replace the film's where they fit, and give
 * a few events their first sound (FILM_USES). `?newsfx=off` plays the
 * previous sounds instead (PREVIOUS_SFX), a kill switch.
 */
import { pickLevel } from './engine';

/**
 * The clips as supplied (assets/audio/sfx/<name>.ogg), measured with ffmpeg's
 * ebur128 over the whole file: integrated loudness, sample peak, length. All
 * are 44.1 kHz stereo and cut hard at both ends, so every play fades in and
 * out over a few milliseconds (FILM_FADE_IN_S, FILM_FADE_OUT_S).
 */
export const FILM_CLIPS = {
	actuator: { lufs: -13.0, peakDb: -4.6, seconds: 1.116 },
	afterburner: { lufs: -12.0, peakDb: -2.3, seconds: 2.215 },
	afterburner2: { lufs: -9.2, peakDb: -1.7, seconds: 1.51 },
	big_explosion: { lufs: -8.9, peakDb: -2.0, seconds: 3.5 },
	big_explosion2: { lufs: -7.0, peakDb: -1.4, seconds: 5.021 },
	gunfire: { lufs: -7.4, peakDb: -1.4, seconds: 1.419 },
	machine_gun: { lufs: -8.2, peakDb: -1.6, seconds: 1.701 },
	machine_gun_fire: { lufs: -9.2, peakDb: -2.8, seconds: 2.12 },
	mech_footstep: { lufs: -18.1, peakDb: -7.3, seconds: 1.001 },
	sdf1_alarm: { lufs: -14.1, peakDb: -6.2, seconds: 3.505 },
	/*
	 * David's cleaner effects (#728), his own files, 44.1 kHz stereo Ogg Vorbis
	 * like the film's, measured the same way. Several open on a moment of
	 * silence (some on a faint click before it), so each says where its sound
	 * starts (`start`, s) and, where the file runs on into a second sound,
	 * where to stop (`end`, s): every play takes that stretch unless told
	 * otherwise. mech_footstep.ogg ships as mech_footstep_clean, beside the
	 * film's footstep it replaces.
	 */
	building_explosion: { lufs: -10.3, peakDb: 0.3, seconds: 4.015, start: 0.07 },
	exiting_veritech: { lufs: -14.8, peakDb: -4.3, seconds: 2.005 },
	explosion: { lufs: -11.5, peakDb: -0.9, seconds: 2.504, start: 0.47 },
	heavy_laser_beam: { lufs: -10.8, peakDb: -0.9, seconds: 3.012, start: 0.22 },
	mech_footstep_clean: { lufs: -22.2, peakDb: -10.6, seconds: 1.523, start: 0.68 },
	mech_gun_movement: { lufs: -14.8, peakDb: -5.0, seconds: 1.721, start: 0.08 },
	/** A jump (0.34-2.16 s), then a second, shorter one the file runs on into. */
	mech_jump_1: { lufs: -11.0, peakDb: -0.1, seconds: 3.008, start: 0.34, end: 2.16 },
	mech_jump_2: { lufs: -7.0, peakDb: -0.9, seconds: 1.517 },
	mech_takeoff: { lufs: -15.6, peakDb: -4.5, seconds: 4.205, start: 0.53 },
	single_laser_fired_1: { lufs: -8.2, peakDb: 1.6, seconds: 1.008, start: 0.1 },
	single_laser_fired_2: { lufs: -8.6, peakDb: -0.9, seconds: 1.003, start: 0.19 },
	veritech_gunfire: { lufs: -8.9, peakDb: 0.1, seconds: 5.016, start: 0.13 },
	veritech_transform: { lufs: -10.1, peakDb: -0.5, seconds: 2.216, start: 0.35 },
	/*
	 * The disc going into the boombox (#881), supplied by David as a 48 kHz
	 * stereo WAV (assets/audio/sfx/boombox_disc_insert.wav), so unlike the
	 * clips above its .ogg and .m4a are both encoded from it (tools/audio/
	 * sfx-loops SFX_ONESHOTS), raised and its first spike limited
	 * (DISC_INSERT_LIMIT, #993; the WAV is -29.7 LUFS, peak -8.0). Measured on
	 * the files as shipped, the peak the louder codec's (the AAC). It clicks
	 * from its first sample, twice (0.04 s and 0.22 s in); its tail is under
	 * -36 dB after 0.36 s. Its length is the wait before the song
	 * (core/cassette CASSETTE.insertMs). #1187's auto-trim cut the silent tail,
	 * so the shipped file is 0.425 s (both codecs; re-measured, #1584, and held
	 * by sfx-loops.test.ts). lufs and peakDb are the untrimmed file's, kept on
	 * purpose: the trim removed only inaudible tail, and re-measuring the shorter
	 * file reads about 4 dB louder (-15.7), which would make the click quieter.
	 */
	boombox_disc_insert: { lufs: -19.7, peakDb: -1.9, seconds: 0.425 },
	/*
	 * David's airlock close (#850 C), supplied as a 48 kHz stereo WAV
	 * (assets/audio/sfx/airlock_close.wav), so unlike the clips above its .ogg
	 * and .m4a are both encoded from it (tools/audio/sfx-loops SFX_ONESHOTS),
	 * cut to core/audio/raidShutter AIRLOCK_TRIM: the last of the rush, the
	 * clang 0.65 s in, the hiss dying away. Measured on the files as shipped,
	 * the peak the louder codec's (the AAC).
	 */
	airlock_close: { lufs: -16.4, peakDb: -0.9, seconds: 2.37 },
	/*
	 * David's lift arrival chime (#867), supplied as a 48 kHz stereo WAV
	 * (assets/audio/sfx/elevator_has_arrived.wav), so unlike the clips above
	 * its .ogg and .m4a are both encoded from it, as supplied (tools/audio/
	 * sfx-loops SFX_ONESHOTS). Measured on the WAV the same way. It rings from
	 * its first sample and is silent after about 1.3 s.
	 */
	elevator_has_arrived: { lufs: -16.7, peakDb: -2.9, seconds: 2.0 },
	/*
	 * David's tram chime (#1016), supplied as a 48 kHz stereo WAV
	 * (assets/audio/sfx/arrival_and_departure_chime.wav), so its .ogg and .m4a
	 * are both encoded from it, as supplied (tools/audio/sfx-loops
	 * SFX_ONESHOTS). Measured on the WAV the same way: quiet as supplied, it
	 * rings from its first moments and dies away to silence by its end.
	 */
	arrival_and_departure_chime: { lufs: -33.1, peakDb: -17.6, seconds: 5.0 },
	/*
	 * David's hangar lift (#2419), supplied as a 48 kHz stereo WAV
	 * (assets/audio/sfx/hangar_lift.wav), so its .ogg and .m4a are both
	 * encoded from it (tools/audio/sfx-loops SFX_ONESHOTS), auto-trimmed.
	 * Measured on the files as shipped, the peak the louder codec's (the Ogg).
	 * The motor runs from its first moments to the stop's clunk 5.1 s in
	 * (core/spacy/lift LIFT.rideMs), then rings out.
	 */
	hangar_lift: { lufs: -15.9, peakDb: -0.8, seconds: 7.385 },
	/*
	 * David's intruder alert (#1007), his own file, supplied as Ogg Opus (48 kHz
	 * stereo) rather than Vorbis: the .ogg is its master and ships untouched,
	 * like the film's, and only its AAC copy is encoded (tools/audio/sfx-loops
	 * SFX_FILM). Measured the same way. It opens on 0.1 s of near silence.
	 */
	intruder_alerted: { lufs: -11.4, peakDb: -0.5, seconds: 2.014, start: 0.1 },
	/*
	 * Zentradi radio chatter (#1257), from David's 30 s zentradi_chatter.wav:
	 * six short call-outs cut from it with ffmpeg, each with 0.25 s of silence
	 * after it, turned down 4 dB (tools/audio/sfx-loops SFX_ONESHOTS; never
	 * trimmed: core/audio/foes CHATTER_TAKES seeks into it). Measured on the
	 * files as shipped, the peak the louder codec's (the Ogg).
	 *
	 * #1588: the clip every intruder but Miriya calls out in is that chatter
	 * lowered 2 semitones (formants 1.5), a gentle high shelf, the same 11.79 s
	 * and call-outs, levelled back to -13.6 LUFS: zentradi_chatter_low.
	 */
	zentradi_chatter_low: { lufs: -13.8, peakDb: -3.0, seconds: 11.79 },
	/*
	 * Miriya's voice (#1462, core/audio/miriyaVoice): zentradi_chatter
	 * pitch-shifted with ffmpeg's rubberband, +5 semitones, formants up 3, the
	 * same 11.79 s and the same call-outs at the same times, so CHATTER_TAKES
	 * seek into it alike. Measured the same way, the peak the louder codec's.
	 */
	zentradi_chatter_miriya_b: { lufs: -13.7, peakDb: -2.9, seconds: 11.79 },
	/*
	 * David's extra explosion (#3743), supplied as a 44.1 kHz Ogg Vorbis with
	 * identical stereo channels, brought in via `npm run audio:add` (WAV master
	 * assets/audio/sfx/extra_explosion.wav, auto-trimmed from 0.251 s to 2.550 s,
	 * folded to mono, encoded 3 dB down for codec headroom: tools/audio/sfx/
	 * extra_explosion.sfx.ts). Measured on the shipped mono Ogg (-15.8 LUFS,
	 * true peak -2.5 dBFS; AAC -15.7 LUFS, -3.2 dBFS), with `lufs` stored as its
	 * stereo-equivalent loudness (-12.8 LUFS, +3.01 dB for Web Audio's unity
	 * mono-to-stereo upmix) so filmGain matches the stereo explosions directly.
	 */
	extra_explosion: { lufs: -12.8, peakDb: -2.5, seconds: 2.55 }
} as const;

export type FilmClip = keyof typeof FILM_CLIPS;
export const FILM_CLIP_NAMES = Object.keys(FILM_CLIPS) as FilmClip[];

/** Where `clip`'s sound starts (s): past any silence it opens on. */
export function clipStart(clip: FilmClip): number {
	const c: { readonly seconds: number; readonly start?: number } = FILM_CLIPS[clip];
	return c.start ?? 0;
}

/** Where `clip`'s sound ends (s): its own end, unless the file runs on into another. */
export function clipEnd(clip: FilmClip): number {
	const c: { readonly end?: number; readonly seconds: number } = FILM_CLIPS[clip];
	return c.end ?? c.seconds;
}

/** A place a clip plays: which clips take turns there, and how loud it lands (LUFS). */
export interface FilmUse {
	readonly clips: readonly FilmClip[];
	readonly lufs: number;
}

/*
 * Levels against the mix as it stands (core/audio/engine, ambience, catapult):
 * the music -14.8 LUFS, the jet about -24 at half throttle, the afterburner
 * loop about -19 at full boost, the catapult's kick about -23, the battle bed
 * about -41 with its loudest second near -34. The film clips were mastered
 * hot (-7 to -13 LUFS), so every gain here turns them down. David's cleaner
 * effects (#728) take each replaced sound's level, so the mix holds; the
 * events they give a first sound sit beside their neighbours (Taste.md).
 */
export const FILM_USES = {
	/** Boost lighting (afterburner, afterburner2 in turn): a roar over the burner loop, then the loop carries it. */
	boost: { clips: ['afterburner', 'afterburner2'], lufs: -20 },
	/** The SDF-1's alarm: heard from the cockpit, well under the music. */
	alarm: { clips: ['sdf1_alarm'], lufs: -25 },
	/** Guardian and Battloid transforms: the joints driving, about level with the jet. */
	transform: { clips: ['veritech_transform'], lufs: -22 },
	/** The landing gear going up or down: the film's actuator, smaller. */
	gear: { clips: ['actuator'], lufs: -28 },
	/**
	 * Back to Fighter from Guardian or Battloid (#728): the takeoff's thrust,
	 * under the transform, about level with boost's ignition.
	 */
	takeoff: { clips: ['mech_takeoff'], lufs: -21 },
	/** The pilot climbing out of the Veritech (#728): near, about a shutter door's level. */
	exit: { clips: ['exiting_veritech'], lufs: -24 },
	/** A Guardian or Battloid foot at full strength (core/guardian/view footfallThudAt): the catapult kick's level. */
	footfall: { clips: ['mech_footstep_clean'], lufs: -21 },
	/** Distant guns in the battle ambience, before its gain and low-pass. */
	battleGun: { clips: ['gunfire', 'machine_gun', 'machine_gun_fire'], lufs: -37 },
	/** Distant explosions in the battle ambience: a thump over the bed, never over the engine. */
	battleBlast: { clips: ['big_explosion', 'big_explosion2', 'extra_explosion'], lufs: -33 },
	/** The seam for a hit that destroys (core/combat/damage 'killed'): near, over the engine. */
	kill: { clips: ['explosion', 'extra_explosion'], lufs: -19 },
	/** The SDF-1's breach torn open (#390): the explosion, near and heavy, over the engine. */
	breachBlast: { clips: ['explosion', 'extra_explosion'], lufs: -18 },
	/**
	 * A missile bursting (#221): the same explosion, small and quick (played
	 * sped up, core/audio/missile BURST_RATES), under the kill. Many land
	 * together; ones closer than BURST_GAP_MS share one.
	 */
	missileBurst: { clips: ['explosion', 'extra_explosion'], lufs: -25 },
	/**
	 * A car going up (#479): the same explosion, at full speed, as loud at the
	 * car as a kill, falling off with distance (core/city/carBlast blastFalloff).
	 */
	carBlast: { clips: ['explosion', 'extra_explosion'], lufs: -20 },
	/**
	 * A building's fall (#581), as it starts to sink: its explosion, at a car's
	 * level, falling off the same way. David's building_collapse plays with it
	 * (core/audio/city).
	 */
	buildingBlast: { clips: ['building_explosion', 'extra_explosion'], lufs: -20 },
	/**
	 * The player's gun pod (#220), held: sustained fire, over the engine and the
	 * footsteps, under the music's peaks. Takes in turn (PLAYER_GUN).
	 */
	playerGun: { clips: ['veritech_gunfire'], lufs: -19 },
	/**
	 * A city foe's pulse guns (#482), one burst at a time, at the foe: at its
	 * level within CITY_DISTANCE.halfAt, falling off with distance as the
	 * city's sounds do (core/audio/foes). Takes in turn (FOE_GUN).
	 */
	foeGun: { clips: ['single_laser_fired_1', 'single_laser_fired_2'], lufs: -18 },
	/** A city foe's impact cannon firing its pair (#728): the heavy beam, at the foe, at its guns' level. */
	foeCannon: { clips: ['heavy_laser_beam'], lufs: -18 },
	/** A city foe's joints as it turns sharply or swings its aim (#482, guide/creak): at the foe. */
	foeActuator: { clips: ['mech_gun_movement'], lufs: -22 },
	/** A battle pod's foot coming down, or landing (#448): the mech footstep, at the pod. */
	foeStep: { clips: ['mech_footstep_clean'], lufs: -23 },
	/** A battle pod jumping on its sole thrusters (#728): the two jumps in turn, at the pod, a step's level. */
	foeJump: { clips: ['mech_jump_1', 'mech_jump_2'], lufs: -22 },
	/**
	 * The Battloid's thruster hop pushing off (#742, core/guardian 'hopped'):
	 * the pod jump's two takes in turn, at its level. Heard at the ear, so as
	 * loud as a pod jumping right beside it. Taste call (taste:audio).
	 */
	hop: { clips: ['mech_jump_1', 'mech_jump_2'], lufs: -22 },
	/**
	 * The disc going into the boombox (#881): David's click, at the stereo,
	 * heard where the pilot stands (HEARD_NEAR, #993). A click is nearly all
	 * peak: -24 integrated over its whole file is about -20 over its loudest
	 * 0.4 s, just over the song it leads into (core/audio/cassetteSong, about
	 * -22 at the stereo), and peaks 6.2 dB under full scale alone, inside the
	 * headroom every use keeps. Raised 4 LU from #884's -28 when David still
	 * could not hear it (#993), on top of the 8 dB the walls took. The song
	 * starts when it ends (core/cassette CASSETTE.insertMs). Guess (Taste.md).
	 */
	discInsert: { clips: ['boombox_disc_insert'], lufs: -24 },
	/**
	 * A raid's emergency shutter slamming shut behind the last of a wave
	 * (#834, card #850 C, core/audio/raidShutter): David's airlock close, at
	 * the hole, 4 LU under the wall blast that opened it (breachBlast -18),
	 * falling off past SHUTTER_SLAM.near. Taste call (taste:audio).
	 */
	shutterSlam: { clips: ['airlock_close'], lufs: -22 },
	/**
	 * A building lift opening on the pilot's floor (#867, core/audio/liftChime):
	 * David's chime, at the doors, a shade under their rush (core/audio/doors
	 * DOOR_LUFS open -25) and over the pilot's footsteps (-31), falling off
	 * past LIFT_CHIME_NEAR as the doors' do.
	 */
	liftChime: { clips: ['elevator_has_arrived'], lufs: -27 },
	/**
	 * A tram arriving at a station and, as its doors begin to close, leaving it
	 * (#1016, core/audio/tram): David's chime, at the train, a shade over the
	 * lift's (-27) as it calls the whole platform, falling off past
	 * TRAM_SOUND.chimeNear. Taste call (taste:audio).
	 */
	tramChime: { clips: ['arrival_and_departure_chime'], lufs: -25 },
	/**
	 * The U.N. Spacy hangar's deck leaving a stop, down or up (#2419, core/spacy
	 * step rideStart): David's lift, at the deck, under the shutter's slam
	 * (-22) and over the lift chime (-27), falling off past HANGAR_LIFT_SOUND.near
	 * (core/audio/hangarLift). It replaces #2228's synthesised groan on this
	 * lift. Taste call (taste:audio): the level is a guess.
	 */
	hangarLift: { clips: ['hangar_lift'], lufs: -23 },
	/**
	 * A Zentraedi has heard or spotted you (#449, #1007): David's alert, at the
	 * ear, whatever spotted you and wherever you are, at the breach blast's
	 * level, so it cuts through the battle and the guns. Taste call
	 * (taste:audio). `?alertsfx=off`, or `?newsfx=off`, plays the synthesised
	 * sting it replaced instead (ui/sting, alertSound).
	 */
	alert: { clips: ['intruder_alerted'], lufs: -18 },
	/**
	 * An intruder calling to the others (#1257, core/body/events 'call'):
	 * David's Zentradi chatter, one short call-out at a time (core/audio/foes
	 * CHATTER_TAKES), at the foe, a shade under its guns (foeGun -18), falling
	 * off with distance as the city's sounds do. Taste call (taste:audio).
	 */
	foeChatter: { clips: ['zentradi_chatter_low', 'zentradi_chatter_miriya_b'], lufs: -20 },
	/**
	 * A big blast coming back off the SDF-1's hull (#3129, core/audio/hullEcho,
	 * Experimental): the clip that blast played, before the low-pass, which takes
	 * 3 to 4 LU more. The nearest return so lands about 10 LU under the kill.
	 */
	hullEcho: { clips: ['explosion', 'building_explosion', 'extra_explosion'], lufs: -26 }
} as const satisfies Record<string, FilmUse>;

export type FilmUseName = keyof typeof FILM_USES;

/**
 * The uses heard where the pilot stands (#993): sounds the pilot sets off by
 * hand, at arm's length or in their own building. They play straight onto the
 * master, never through the outside bus (core/audio/muffle), whose walls are
 * for the world beyond them: a click at the boombox the pilot is touching, or
 * the lift opening on their floor, is not behind a wall. Indoors, the walls'
 * low-pass took 8 dB off the disc's click at the ear, measured in the real
 * insert flow. Everything else is the world outside: the machines, the foes,
 * the explosions, the raid shutters in the hold.
 */
export const HEARD_NEAR: ReadonlySet<FilmUseName> = new Set<FilmUseName>([
	'discInsert',
	'liftChime',
	'exit'
]);

/**
 * The sounds before #728, for `?newsfx=off`: each replaced use's film clips
 * at the same level, and nothing where David's set gave an event its first
 * sound. A building's fall played the car's explosion.
 */
export const PREVIOUS_FILM_USES: Readonly<Record<FilmUseName, FilmUse>> = {
	...FILM_USES,
	transform: { clips: ['actuator'], lufs: -22 },
	takeoff: { clips: [], lufs: -21 },
	exit: { clips: [], lufs: -24 },
	footfall: { clips: ['mech_footstep'], lufs: -21 },
	kill: { clips: ['big_explosion', 'big_explosion2', 'extra_explosion'], lufs: -19 },
	breachBlast: { clips: ['big_explosion', 'big_explosion2', 'extra_explosion'], lufs: -18 },
	missileBurst: { clips: ['big_explosion', 'big_explosion2', 'extra_explosion'], lufs: -25 },
	carBlast: { clips: ['big_explosion', 'big_explosion2', 'extra_explosion'], lufs: -20 },
	buildingBlast: { clips: ['big_explosion', 'big_explosion2', 'extra_explosion'], lufs: -20 },
	playerGun: { clips: ['gunfire', 'machine_gun_fire'], lufs: -19 },
	foeGun: { clips: ['machine_gun', 'machine_gun_fire'], lufs: -18 },
	foeCannon: { clips: [], lufs: -18 },
	foeActuator: { clips: ['actuator'], lufs: -22 },
	foeStep: { clips: ['mech_footstep'], lufs: -23 },
	foeJump: { clips: [], lufs: -22 },
	hop: { clips: [], lufs: -22 },
	discInsert: { clips: [], lufs: -24 },
	shutterSlam: { clips: [], lufs: -22 },
	liftChime: { clips: [], lufs: -27 },
	tramChime: { clips: [], lufs: -25 },
	// Not one of #728's: David's lift plays with either set.
	hangarLift: FILM_USES.hangarLift,
	alert: { clips: [], lufs: -18 },
	// Not one of #728's: the chatter plays with either set.
	foeChatter: FILM_USES.foeChatter,
	hullEcho: { clips: ['big_explosion', 'big_explosion2', 'extra_explosion'], lufs: -26 }
};

/** One stretch of a clip the gun pod chains: from and to, seconds into the file. */
export interface GunTake {
	readonly clip: FilmClip;
	readonly from: number;
	readonly to: number;
}

/**
 * The gun pod's sound (#220), while the trigger is held: sustained fire, one
 * take chained into the next a little before it ends, so a long burst never
 * stops; let go and it falls away fast, so a tap is a short "brrt". David's
 * veritech_gunfire (#728) is one steady take, from its first round 0.13 s in
 * to just short of the file's hard end, chained into itself. Taste call
 * (taste:audio).
 */
export const PLAYER_GUN = {
	takes: [{ clip: 'veritech_gunfire', from: 0.13, to: 4.95 }] as readonly GunTake[],
	/** Seconds the next take starts before this one ends. */
	overlapS: 0.06,
	/** Seconds the fire falls away over once the trigger lets go. */
	releaseS: 0.07,
	/** How far ahead (s) the next take is scheduled, so a slow frame never leaves a gap. */
	leadS: 0.15
} as const;

/**
 * The film's gun takes before #728 (envelopes measured with ffmpeg): gunfire's
 * opens on its first round with no lead-in, and its tail thins after about
 * 1.05 s; machine_gun_fire opens on 50 ms of room and runs steady to about
 * 1.95 s. machine_gun's 0.2 s lead-in stays with the distant battle.
 */
export const PREVIOUS_GUN_TAKES: readonly GunTake[] = [
	{ clip: 'gunfire', from: 0, to: 1.05 },
	{ clip: 'machine_gun_fire', from: 0.05, to: 1.95 }
];

/** The linear gain that lands `clip` at `lufs`. */
export function filmGain(clip: FilmClip, lufs: number): number {
	return 10 ** ((lufs - FILM_CLIPS[clip].lufs) / 20);
}

/** Which of a use's clips plays the `n`th time: two takes of one sound alternate. */
export function nextVariant(clips: readonly FilmClip[], n: number): number {
	return n % clips.length;
}

/** Seconds every play fades in over, and out over at its end: the clips are cut hard. */
export const FILM_FADE_IN_S = 0.005;
export const FILM_FADE_OUT_S = 0.04;

/**
 * How far into the transform's clip the Cyclone's change goes (#3298), s: it has
 * died down 18 dB by then, and run through in the change's 0.75 s it is about
 * twice as fast. A guess (taste:audio), not yet heard by David.
 */
export const FOLD_UNTIL_S = 1.9;

/**
 * Where a footfall starts in the film's mech_footstep.ogg, seconds: the clip
 * opens on about 0.3 s of the film's room before the foot lands, which would
 * put the thud a third of a second behind the camera's jolt. David's
 * mech_footstep_clean (#728) says its own (clipStart).
 */
export const FOOTSTEP_OFFSET = 0.28;
/** A landing plays the footstep slower: heavier, and lower, than a stride. */
export const LANDING_RATE = 0.85;

/**
 * Which effects play (#728): every use's clips, the gun pod's takes, and the
 * footstep with where its thud starts. NEW_SFX is David's cleaner set, what
 * ships; PREVIOUS_SFX what played before it.
 */
export interface FilmSet {
	readonly fresh: boolean;
	readonly uses: Readonly<Record<FilmUseName, FilmUse>>;
	readonly gunTakes: readonly GunTake[];
	readonly footstep: { readonly clip: FilmClip; readonly from: number };
}

export const NEW_SFX: FilmSet = {
	fresh: true,
	uses: FILM_USES,
	gunTakes: PLAYER_GUN.takes,
	footstep: { clip: 'mech_footstep_clean', from: clipStart('mech_footstep_clean') }
};

export const PREVIOUS_SFX: FilmSet = {
	fresh: false,
	uses: PREVIOUS_FILM_USES,
	gunTakes: PREVIOUS_GUN_TAKES,
	footstep: { clip: 'mech_footstep', from: FOOTSTEP_OFFSET }
};

/**
 * Reads `newsfx=off` (#728, a kill switch): the previous sounds; anything
 * else, David's new set. `alertsfx=off` (#1007, a kill switch) takes only the
 * intruder alert back to the synthesised sting.
 */
export function pickFilmSet(search: string): FilmSet {
	const params = new URLSearchParams(search);
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	const off = (word: string) => params.get(word)?.trim().toLowerCase() === 'off';
	const set = off('newsfx') ? PREVIOUS_SFX : NEW_SFX;
	if (!off('alertsfx') || set.uses.alert.clips.length === 0) return set;
	return { ...set, uses: { ...set.uses, alert: { ...set.uses.alert, clips: [] } } };
}

/**
 * What sounds when a Zentraedi hears or spots you (#449, #1007): David's clip
 * (FILM_USES.alert) when the set plays one and the film's sound is on, else
 * the synthesised sting (ui/sting) it replaced. The one place this is chosen.
 */
export function alertSound(set: FilmSet, filmLevel: number | null): 'clip' | 'sting' {
	return filmLevel !== null && set.uses.alert.clips.length > 0 ? 'clip' : 'sting';
}

/** Every clip a set plays: what the film's sound fetches. */
export function setClips(set: FilmSet): FilmClip[] {
	const all = new Set<FilmClip>();
	for (const use of Object.values(set.uses)) for (const clip of use.clips) all.add(clip);
	for (const take of set.gunTakes) all.add(take.clip);
	all.add(set.footstep.clip);
	return FILM_CLIP_NAMES.filter((clip) => all.has(clip));
}

/** Reads `film=off` (null) or `film=<dB>` (a trim); anything else is unity. */
export function pickFilmLevel(search: string): number | null {
	return pickLevel(search, 'film');
}

/** The boost ignition's state: whether boost is held, and ms since the last ignition. */
export interface BurnerState {
	readonly lit: boolean;
	readonly sinceMs: number;
}

export const BURNER_IDLE: BurnerState = { lit: false, sinceMs: Infinity };
/** A boost tapped again sooner than this does not re-ignite: no stutter. */
export const BURNER_GAP_MS = 900;
/** Seconds the ignition takes to fall away once boost lets go: the burner loop fades with it. */
export const BURNER_RELEASE_S = 0.12;

/** One step of boost: `ignite` as it lights, `release` as it lets go. */
export function stepBurner(
	state: BurnerState,
	boost: boolean,
	dtMs: number
): { state: BurnerState; ignite: boolean; release: boolean } {
	const sinceMs = state.sinceMs + (dtMs > 0 ? dtMs : 0);
	if (boost && !state.lit) {
		const ignite = sinceMs >= BURNER_GAP_MS;
		return { state: { lit: true, sinceMs: ignite ? 0 : sinceMs }, ignite, release: false };
	}
	if (!boost && state.lit) return { state: { lit: false, sinceMs }, ignite: false, release: true };
	return { state: { ...state, sinceMs }, ignite: false, release: false };
}

/** Seconds between two shots of the battle's distant fire, least and most. */
export const BATTLE_GAP_S = [4, 11] as const;
/** Share of the distant shots that are explosions; the rest are guns. */
const BLAST_SHARE = 0.35;
/** How far either side the distant fire is panned. */
const BATTLE_PAN = 0.8;
/** A shot's distance, as dB under its use's level: some nearer, some further. */
const BATTLE_SPREAD_DB = 8;
/** playbackRate range: no two shots quite alike. */
const BATTLE_RATE = [0.9, 1.04] as const;

/** One distant shot to play. */
export interface BattleShot {
	readonly clip: FilmClip;
	/** Linear gain, before the ambience's own gain and low-pass. */
	readonly gain: number;
	readonly pan: number;
	readonly rate: number;
}

/** Ms to the next distant shot; NaN before the first is drawn. */
export interface BattleState {
	readonly leftMs: number;
}

export const BATTLE_IDLE: BattleState = { leftMs: NaN };

function gap(random: () => number): number {
	return 1000 * (BATTLE_GAP_S[0] + (BATTLE_GAP_S[1] - BATTLE_GAP_S[0]) * random());
}

/**
 * Advances the battle ambience's distant fire by a frame (#310): every few
 * seconds, a gun burst or an explosion somewhere off in the battle, panned
 * and at a distance. The first waits a whole gap, so the bed has faded in.
 */
export function scheduleBattle(
	state: BattleState,
	dtMs: number,
	// eslint-disable-next-line robotech/no-wall-clock -- default draw for sound variety only; a seeded default would change which clips play
	random: () => number = Math.random
): { state: BattleState; shot: BattleShot | null } {
	const before = Number.isNaN(state.leftMs) ? gap(random) : state.leftMs;
	const leftMs = before - (dtMs > 0 ? dtMs : 0);
	if (leftMs > 0) return { state: { leftMs }, shot: null };
	const use = random() < BLAST_SHARE ? FILM_USES.battleBlast : FILM_USES.battleGun;
	const clip = use.clips[Math.min(use.clips.length - 1, Math.floor(random() * use.clips.length))]!;
	const lufs = use.lufs - BATTLE_SPREAD_DB * random();
	return {
		state: { leftMs: leftMs + gap(random) },
		shot: {
			clip,
			gain: filmGain(clip, lufs),
			pan: BATTLE_PAN * (2 * random() - 1),
			rate: BATTLE_RATE[0] + (BATTLE_RATE[1] - BATTLE_RATE[0]) * random()
		}
	};
}

/**
 * How many times the SDF-1's alarm clip plays each time the alarm sounds: it
 * always sounds twice running (David, #390). The audio check counts plays.
 */
export const ALARM_PLAYS = 2;

/** What alarmDue reads of a run (core/run Run). */
interface AlarmView {
	readonly intro?: { readonly phase: string; readonly phaseMs: number } | null;
	readonly arrival?: { readonly ms: number } | null;
}

/**
 * Whether the SDF-1's alarm sounds between two steps: as the deck beat starts
 * (the launch, after the press), and as the arrival starts down through the
 * city's broken ceiling (the breach into Macross City, #215).
 *
 * The deck beat starts on its first tick, the step that leaves deck at 0 ms:
 * a pass from the title enters it on the press, a replay is built standing in
 * it (core/intro createIntro 'deck'), and both run that tick once (#2053).
 */
export function alarmDue(before: AlarmView, after: AlarmView): boolean {
	const fresh = (v: AlarmView) => v.intro?.phase === 'deck' && v.intro.phaseMs === 0;
	if (fresh(before) && !fresh(after)) return true;
	return before.arrival?.ms === 0 && (after.arrival?.ms ?? 0) > 0;
}

/**
 * Whether the SDF-1's breach was torn open between two steps (#390): the
 * explosion, the heavy smoke and the double alarm all start on this step.
 */
export function breachTorn(
	before: { readonly mission: { readonly opened: boolean } },
	after: { readonly mission: { readonly opened: boolean } }
): boolean {
	return !before.mission.opened && after.mission.opened;
}

/** Whether a transform press landed between two steps (core/guardian/mode form). */
export function formChanged(
	before: { readonly form: string } | null,
	after: { readonly form: string } | null
): boolean {
	return !!before && !!after && before.form !== after.form;
}

/**
 * Whether a press sent Guardian or Battloid back to Fighter between two steps
 * (#728): the takeoff that hands back to the flight model (core/guardian).
 */
export function tookOff(
	before: { readonly form: string } | null,
	after: { readonly form: string } | null
): boolean {
	return formChanged(before, after) && after!.form === 'fighter';
}

/**
 * Whether the landing gear's actuator turns this step (#1850 review): it answers
 * the same core `landing.gear` event as the `landing_gear` clip (core/audio/gear),
 * so a gear move core keeps quiet, such as the transform back to Fighter, is
 * silent in both.
 */
export function gearActuated(landing: { readonly gear?: 'down' | 'up' } | undefined): boolean {
	return !!landing?.gear;
}
