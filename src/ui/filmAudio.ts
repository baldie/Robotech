import actuatorOgg from '../../assets/audio/sfx/actuator.ogg?url';
import actuatorAac from '../../assets/audio/sfx/actuator.m4a?url';
import afterburnerOgg from '../../assets/audio/sfx/afterburner.ogg?url';
import afterburnerAac from '../../assets/audio/sfx/afterburner.m4a?url';
import afterburner2Ogg from '../../assets/audio/sfx/afterburner2.ogg?url';
import afterburner2Aac from '../../assets/audio/sfx/afterburner2.m4a?url';
import bigExplosionOgg from '../../assets/audio/sfx/big_explosion.ogg?url';
import bigExplosionAac from '../../assets/audio/sfx/big_explosion.m4a?url';
import bigExplosion2Ogg from '../../assets/audio/sfx/big_explosion2.ogg?url';
import bigExplosion2Aac from '../../assets/audio/sfx/big_explosion2.m4a?url';
import gunfireOgg from '../../assets/audio/sfx/gunfire.ogg?url';
import gunfireAac from '../../assets/audio/sfx/gunfire.m4a?url';
import machineGunOgg from '../../assets/audio/sfx/machine_gun.ogg?url';
import machineGunAac from '../../assets/audio/sfx/machine_gun.m4a?url';
import machineGunFireOgg from '../../assets/audio/sfx/machine_gun_fire.ogg?url';
import machineGunFireAac from '../../assets/audio/sfx/machine_gun_fire.m4a?url';
import footstepOgg from '../../assets/audio/sfx/mech_footstep.ogg?url';
import footstepAac from '../../assets/audio/sfx/mech_footstep.m4a?url';
import alarmOgg from '../../assets/audio/sfx/sdf1_alarm.ogg?url';
import alarmAac from '../../assets/audio/sfx/sdf1_alarm.m4a?url';
import buildingExplosionOgg from '../../assets/audio/sfx/building_explosion.ogg?url';
import buildingExplosionAac from '../../assets/audio/sfx/building_explosion.m4a?url';
import exitingVeritechOgg from '../../assets/audio/sfx/exiting_veritech.ogg?url';
import exitingVeritechAac from '../../assets/audio/sfx/exiting_veritech.m4a?url';
import explosionOgg from '../../assets/audio/sfx/explosion.ogg?url';
import explosionAac from '../../assets/audio/sfx/explosion.m4a?url';
import heavyLaserBeamOgg from '../../assets/audio/sfx/heavy_laser_beam.ogg?url';
import heavyLaserBeamAac from '../../assets/audio/sfx/heavy_laser_beam.m4a?url';
import mechFootstepCleanOgg from '../../assets/audio/sfx/mech_footstep_clean.ogg?url';
import mechFootstepCleanAac from '../../assets/audio/sfx/mech_footstep_clean.m4a?url';
import mechGunMovementOgg from '../../assets/audio/sfx/mech_gun_movement.ogg?url';
import mechGunMovementAac from '../../assets/audio/sfx/mech_gun_movement.m4a?url';
import mechJump1Ogg from '../../assets/audio/sfx/mech_jump_1.ogg?url';
import mechJump1Aac from '../../assets/audio/sfx/mech_jump_1.m4a?url';
import mechJump2Ogg from '../../assets/audio/sfx/mech_jump_2.ogg?url';
import mechJump2Aac from '../../assets/audio/sfx/mech_jump_2.m4a?url';
import mechTakeoffOgg from '../../assets/audio/sfx/mech_takeoff.ogg?url';
import mechTakeoffAac from '../../assets/audio/sfx/mech_takeoff.m4a?url';
import singleLaserFired1Ogg from '../../assets/audio/sfx/single_laser_fired_1.ogg?url';
import singleLaserFired1Aac from '../../assets/audio/sfx/single_laser_fired_1.m4a?url';
import singleLaserFired2Ogg from '../../assets/audio/sfx/single_laser_fired_2.ogg?url';
import singleLaserFired2Aac from '../../assets/audio/sfx/single_laser_fired_2.m4a?url';
import veritechGunfireOgg from '../../assets/audio/sfx/veritech_gunfire.ogg?url';
import veritechGunfireAac from '../../assets/audio/sfx/veritech_gunfire.m4a?url';
import veritechTransformOgg from '../../assets/audio/sfx/veritech_transform.ogg?url';
import veritechTransformAac from '../../assets/audio/sfx/veritech_transform.m4a?url';
import discInsertOgg from '../../assets/audio/sfx/boombox_disc_insert.ogg?url';
import discInsertAac from '../../assets/audio/sfx/boombox_disc_insert.m4a?url';
import airlockCloseOgg from '../../assets/audio/sfx/airlock_close.ogg?url';
import airlockCloseAac from '../../assets/audio/sfx/airlock_close.m4a?url';
import elevatorArrivedOgg from '../../assets/audio/sfx/elevator_has_arrived.ogg?url';
import elevatorArrivedAac from '../../assets/audio/sfx/elevator_has_arrived.m4a?url';
import tramChimeOgg from '../../assets/audio/sfx/arrival_and_departure_chime.ogg?url';
import tramChimeAac from '../../assets/audio/sfx/arrival_and_departure_chime.m4a?url';
import hangarLiftOgg from '../../assets/audio/sfx/hangar_lift.ogg?url';
import hangarLiftAac from '../../assets/audio/sfx/hangar_lift.m4a?url';
import intruderAlertedOgg from '../../assets/audio/sfx/intruder_alerted.ogg?url';
import intruderAlertedAac from '../../assets/audio/sfx/intruder_alerted.m4a?url';
import zentradiChatterOgg from '../../assets/audio/sfx/zentradi_chatter_low.ogg?url';
import zentradiChatterAac from '../../assets/audio/sfx/zentradi_chatter_low.m4a?url';
import miriyaVoiceBOgg from '../../assets/audio/sfx/zentradi_chatter_miriya_b.ogg?url';
import miriyaVoiceBAac from '../../assets/audio/sfx/zentradi_chatter_miriya_b.m4a?url';
import extraExplosionOgg from '../../assets/audio/sfx/extra_explosion.ogg?url';
import extraExplosionAac from '../../assets/audio/sfx/extra_explosion.m4a?url';
import { BURST_GAP_MS, BURST_RATES } from '../core/audio/missile';
import { MATES, type MatePlay, type MateSoundKind } from '../core/audio/mates';
import {
	FOE_SOUND,
	FOE_USE,
	admitVoice,
	type FoePlay,
	type FoeSoundKind
} from '../core/audio/foes';
import {
	ALARM_PLAYS,
	BATTLE_IDLE,
	BURNER_IDLE,
	BURNER_RELEASE_S,
	FILM_CLIPS,
	FILM_CLIP_NAMES,
	FILM_FADE_IN_S,
	FILM_FADE_OUT_S,
	FOLD_UNTIL_S,
	FILM_USES,
	HEARD_NEAR,
	NEW_SFX,
	PLAYER_GUN,
	LANDING_RATE,
	clipEnd,
	clipStart,
	filmGain,
	nextVariant,
	scheduleBattle,
	setClips,
	stepBurner,
	type FilmClip,
	type FilmSet,
	type FilmUseName
} from '../core/audio/film';
import type { HullEcho } from '../core/audio/hullEcho';

/** Each clip's built URLs: the .ogg master and its AAC copy (tools/audio/sfx-loops SFX_FILM). */
export const FILM_URLS: Readonly<Record<FilmClip, { readonly ogg: string; readonly aac: string }>> =
	{
		actuator: { ogg: actuatorOgg, aac: actuatorAac },
		afterburner: { ogg: afterburnerOgg, aac: afterburnerAac },
		afterburner2: { ogg: afterburner2Ogg, aac: afterburner2Aac },
		big_explosion: { ogg: bigExplosionOgg, aac: bigExplosionAac },
		big_explosion2: { ogg: bigExplosion2Ogg, aac: bigExplosion2Aac },
		gunfire: { ogg: gunfireOgg, aac: gunfireAac },
		machine_gun: { ogg: machineGunOgg, aac: machineGunAac },
		machine_gun_fire: { ogg: machineGunFireOgg, aac: machineGunFireAac },
		mech_footstep: { ogg: footstepOgg, aac: footstepAac },
		sdf1_alarm: { ogg: alarmOgg, aac: alarmAac },
		building_explosion: { ogg: buildingExplosionOgg, aac: buildingExplosionAac },
		exiting_veritech: { ogg: exitingVeritechOgg, aac: exitingVeritechAac },
		explosion: { ogg: explosionOgg, aac: explosionAac },
		heavy_laser_beam: { ogg: heavyLaserBeamOgg, aac: heavyLaserBeamAac },
		mech_footstep_clean: { ogg: mechFootstepCleanOgg, aac: mechFootstepCleanAac },
		mech_gun_movement: { ogg: mechGunMovementOgg, aac: mechGunMovementAac },
		mech_jump_1: { ogg: mechJump1Ogg, aac: mechJump1Aac },
		mech_jump_2: { ogg: mechJump2Ogg, aac: mechJump2Aac },
		mech_takeoff: { ogg: mechTakeoffOgg, aac: mechTakeoffAac },
		single_laser_fired_1: { ogg: singleLaserFired1Ogg, aac: singleLaserFired1Aac },
		single_laser_fired_2: { ogg: singleLaserFired2Ogg, aac: singleLaserFired2Aac },
		veritech_gunfire: { ogg: veritechGunfireOgg, aac: veritechGunfireAac },
		veritech_transform: { ogg: veritechTransformOgg, aac: veritechTransformAac },
		boombox_disc_insert: { ogg: discInsertOgg, aac: discInsertAac },
		airlock_close: { ogg: airlockCloseOgg, aac: airlockCloseAac },
		elevator_has_arrived: { ogg: elevatorArrivedOgg, aac: elevatorArrivedAac },
		arrival_and_departure_chime: { ogg: tramChimeOgg, aac: tramChimeAac },
		hangar_lift: { ogg: hangarLiftOgg, aac: hangarLiftAac },
		intruder_alerted: { ogg: intruderAlertedOgg, aac: intruderAlertedAac },
		zentradi_chatter_low: { ogg: zentradiChatterOgg, aac: zentradiChatterAac },
		zentradi_chatter_miriya_b: { ogg: miriyaVoiceBOgg, aac: miriyaVoiceBAac },
		extra_explosion: { ogg: extraExplosionOgg, aac: extraExplosionAac }
	};

/** Every film file by name (`gunfire.ogg`, `gunfire.m4a`, ...), for the audio check to decode. */
export function filmFiles(): Record<string, string> {
	return Object.fromEntries(
		FILM_CLIP_NAMES.flatMap((clip) => [
			[`${clip}.ogg`, FILM_URLS[clip].ogg],
			[`${clip}.m4a`, FILM_URLS[clip].aac]
		])
	);
}

/** What the engine's sound (src/ui/engineAudio.ts) lends: the loader and the codec it chose. */
export interface FilmDeps {
	load(url: string): Promise<ArrayBuffer>;
	/** Whether the browser plays Vorbis; Safari gets AAC. */
	readonly ogg: boolean;
}

export interface FilmOptions {
	/** `?film=<dB>`: a trim on every clip. */
	readonly level: number;
	/** The battle ambience's trim (`?ambience=`), or null when it is off: then no distant fire. */
	readonly ambience: number | null;
	/** Whether Guardian is in this run (#218): only then is the footstep fetched (#310). */
	readonly footsteps: boolean;
	/**
	 * Which effects play (#728, core/audio/film pickFilmSet): David's cleaner
	 * set unless `?newsfx=off`. Only its clips are fetched.
	 */
	readonly set?: FilmSet;
	readonly random?: () => number;
	/**
	 * The clock a late alarm is timed on, ms: the run's (core/run Run.clock),
	 * which moves at most MAX_FRAME_MS (core/loop) a frame, so a frame that
	 * stalls the page for seconds never makes the deck beat's alarm too late
	 * while the beat is still on (#570). The page's (performance.now) if absent.
	 */
	readonly now?: () => number;
}

/** What main.ts drives: every place a film clip plays (core/audio/film FILM_USES). */
export interface FilmControls {
	/** Every frame: whether boost is held, frame time, and whether distant battle fire should play (#4395). */
	frame(boost: boolean, dtMs: number, battleOn?: boolean): void;
	/** The SDF-1's alarm (core/audio/film alarmDue). */
	alarm(): void;
	/** A transform press: Guardian or Battloid, either way (core/audio/film formChanged). */
	transform(): void;
	/** The Cyclone's parts moving (#3298), `ms` of its change's `of` to go: the transform's sound, over as they stop. */
	fold(ms: number, of: number): void;
	/** Cuts an in-progress Cyclone fold sound when its own Earth recording takes over (#3447). */
	stopFold(): void;
	/** Back to Fighter from Guardian or Battloid (#728, core/audio/film tookOff): the takeoff. */
	takeoff(): void;
	/** The pilot gets out of the Veritech (#728). */
	exit(): void;
	/** The Battloid pushes off on a thruster hop (#742, core/guardian 'hopped'); quieter, the Cyclone in armour (#3299). */
	hop(strength?: number): void;
	/** The landing gear starts to move: the run step's `landing.gear` event (core/run gearCued). */
	gear(): void;
	/**
	 * Guardian is in the run now (the city's arrival, #302): fetch the footstep
	 * if it is not yet, with no press to play needed (#4500). Called again, it does nothing;
	 * a footfall asks too. `clip`: another's footstep than the set's own.
	 */
	wantFootsteps(clip?: FilmClip): void;
	/** A Guardian or Battloid foot comes down at `strength` (0..1), or it lands. */
	footfall(strength: number, landing: boolean): void;
	/** The seam for a hit that destroys (core/combat/damage 'killed'): not wired until there is one to hear. */
	kill(): void;
	/** The SDF-1's breach is torn open (#390, core/audio/film breachTorn): a big explosion, then the alarm twice. */
	breachTorn(): void;
	/** A missile bursts (#221): a small quick explosion, at most one each BURST_GAP_MS. */
	missileBurst(): void;
	/** A car blows up (#479): a big explosion at `scale` (0..1, its distance off) and `pan` (-1..1). */
	carBlast(scale: number, pan: number): void;
	/** A building's fall (#581, #728): its explosion at `scale` (0..1, its distance off) and `pan`. */
	buildingBlast(scale: number, pan: number): void;
	/**
	 * Minmei's disc going into the boombox (#881): David's click, once, at
	 * `scale` (0..1, the stereo's distance off) and `pan`. The song follows it.
	 */
	discInsert(scale: number, pan: number): void;
	/**
	 * A raid's shutter slams shut behind the last of a wave (#834, #850 C,
	 * core/audio/raidShutter): David's airlock close at `scale` (0..1, the
	 * hole's distance off) and `pan`.
	 */
	shutterSlam(scale: number, pan: number): void;
	/**
	 * A building lift opens on the pilot's floor (#867, core/audio/liftChime):
	 * David's chime at `scale` (0..1, the doors' distance off) and `pan`.
	 */
	liftChime(scale: number, pan: number): void;
	/**
	 * A tram arriving at a station or leaving it (#1016, core/audio/tram):
	 * David's chime at `scale` (0..1, the train's distance off) and `pan`.
	 */
	tramChime(scale: number, pan: number): void;
	/**
	 * The U.N. Spacy hangar's deck leaves a stop (#2419, core/spacy/step
	 * rideStart): David's lift at `scale` (0..1, the deck's distance off) and `pan`.
	 */
	hangarLift(scale: number, pan: number): void;
	/**
	 * A Zentraedi or Invid has heard or spotted you (#449, #1007, #3692): David's
	 * alert, once. Defaults to full level at the ear; Invid alerts pass `scale`
	 * (0..1, distance falloff) and `pan`. main.ts calls it only where
	 * core/audio/film alertSound says 'clip'; elsewhere the synthesised sting
	 * (ui/shieldAudio) plays.
	 */
	alert(scale?: number, pan?: number): void;
	/**
	 * The gun pod (#220), every frame: whether the trigger is held and the gun
	 * firing. Held, the fire sustains, take after take (core/audio/film
	 * PLAYER_GUN); let go, it falls away.
	 */
	gun(firing: boolean): void;
	/**
	 * The city foes' guns and joints (#482, core/audio/foes hearFoes), at most
	 * FOE_SOUND's voices of each at once: a louder one lets the quietest go.
	 */
	foes(plays: readonly (FoePlay | MatePlay)[], lowPower: boolean): void;
	/** A big blast coming back off the SDF-1's hull (#3129, core/audio/hullEcho): the blast's own clip again, dulled. */
	hullEcho(echo: HullEcho): void;
	/** A restart: whatever still sounds falls away. */
	stop(): void;
}

export interface FilmAudio extends FilmControls {
	/**
	 * Inside the engine's graph build: from here clips play into `out` (the
	 * world: the outside bus, muffled with the pilot indoors, #719, or the
	 * engine's master, after which the mute sits), the battle's distant fire
	 * into `far` (the ambience's low-pass, so it is as far off as the bed),
	 * the killing blow into `own` (#637: past the MIA hush), else into `out`;
	 * the uses heard where the pilot stands (HEARD_NEAR, #993) into `near`
	 * (the master itself, never behind the walls), else into `out`.
	 */
	attach(
		ctx: AudioContext,
		out: AudioNode,
		far: AudioNode,
		own?: AudioNode,
		near?: AudioNode
	): void;
	/** How many times each use has started a clip, for the audio check. */
	plays(): Readonly<Record<FilmUseName, number>>;
}

/**
 * A late alarm still plays if it is no later than this on the run's clock,
 * joined where it would be: it is 3.5 s long, and the deck beat it sounds
 * over is 4 s.
 */
const ALARM_LATE_S = 2;

/** Voices each kind placed in the city has at once, the foes' and the other players' (#3034), and the film use it plays. */
const VOICES = {
	...(Object.fromEntries(Object.entries(FOE_SOUND).map(([k, s]) => [k, s.voices])) as {
		[K in FoeSoundKind]: (typeof FOE_SOUND)[K]['voices'];
	}),
	mateGun: MATES.gun.voices,
	mateStep: MATES.step.voices
};
const USE = { ...FOE_USE, mateGun: 'playerGun', mateStep: 'footfall' } as const;

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
}

/**
 * David's film clips (#310) and his cleaner effects (#728), on the engine's
 * context and master so the one Sound mute, the hidden-tab suspend and the
 * audio check's bus all cover them. The alarm is fetched at once (it sounds on
 * the deck, a beat after the launch press); the rest of the set's clips when
 * the context is made at the launch press, and the footstep only where
 * Guardian is (#310: lazy where not needed at boot).
 */
export function createFilmAudio(deps: FilmDeps, options: FilmOptions): FilmAudio {
	const { load, ogg } = deps;
	const random = options.random ?? Math.random;
	const now = options.now ?? (() => performance.now());
	const level = options.level;
	const set = options.set ?? NEW_SFX;
	const footstep = set.footstep.clip;
	const fetched = new Map<FilmClip, Promise<ArrayBuffer>>();
	const buffers = new Map<FilmClip, AudioBuffer>();
	const counts = Object.fromEntries(Object.keys(FILM_USES).map((use) => [use, 0])) as Record<
		FilmUseName,
		number
	>;
	const turns = new Map<FilmUseName, number>();
	const lastPlayed = new Map<FilmUseName, FilmClip>();
	const live = new Set<Voice>();
	let ctx: AudioContext | null = null;
	let out: AudioNode | null = null;
	let far: AudioNode | null = null;
	let own: AudioNode | null = null;
	let near: AudioNode | null = null;
	let burner = BURNER_IDLE;
	/** The Cyclone's change sounding (#3298): one at a time, for it turns round part way. */
	let folding: Voice | null = null;
	let ignition: Voice | null = null;
	/** The alert clip sounding (#3692): one at a time so an escalation never stacks over a quiet tail. */
	let alertVoice: Voice | null = null;
	let battle = BATTLE_IDLE;
	/**
	 * An alarm asked for before it could play: when, on `now`'s clock (ms).
	 * Not the context's: that does not run before the launch press makes it,
	 * nor while it starts.
	 */
	let pendingAlarm: number | null = null;
	/** The gun's takes sounding or scheduled, and when (context time) the next must start. */
	const gunVoices = new Set<Voice>();
	/** When the last missile burst sounded (context time), and which rate it took. */
	let lastBurst = -Infinity;
	let burstTurn = 0;
	let gunNext: number | null = null;
	let gunTurn = 0;
	/** The foes' voices sounding (#482), each with its kind and gain, for the caps. */
	const foeVoices = new Map<Voice, { kind: FoeSoundKind | MateSoundKind; gain: number }>();
	/** The footstep is wanted: Guardian is in the run, from boot or since the arrival. */
	let footstepsWanted = options.footsteps;
	/**
	 * The footsteps to fetch once wanted: the set's, and any other a step has
	 * asked for (#960: an intruder's footfall heard on foot is the film's
	 * mech_footstep), and those fetching or fetched.
	 */
	const footClips = new Set<FilmClip>([footstep]);
	const footStarted = new Set<FilmClip>();

	/** Fetches and decodes each footstep once, as soon as there is a context to decode on. */
	function startFootsteps() {
		if (!footstepsWanted || !ctx) return;
		for (const clip of footClips) {
			if (footStarted.has(clip)) continue;
			footStarted.add(clip);
			decodeClip(ctx, clip).catch((error: unknown) => {
				footStarted.delete(clip);
				fetched.delete(clip);
				console.warn(`Film sound ${clip} unavailable:`, error);
			});
		}
	}

	function fetchClip(clip: FilmClip): Promise<ArrayBuffer> {
		let got = fetched.get(clip);
		if (!got) {
			got = load(ogg ? FILM_URLS[clip].ogg : FILM_URLS[clip].aac);
			got.catch(() => {}); // reported when it is decoded
			fetched.set(clip, got);
		}
		return got;
	}

	function decodeClip(c: AudioContext, clip: FilmClip): Promise<void> {
		// If the codec canPlayType chose will not load or decode, try the other once.
		return fetchClip(clip)
			.then((data) => c.decodeAudioData(data))
			.catch((first: unknown) =>
				load(ogg ? FILM_URLS[clip].aac : FILM_URLS[clip].ogg)
					.then((data) => c.decodeAudioData(data))
					.catch(() => Promise.reject(first))
			)
			.then((buffer) => {
				buffers.set(clip, buffer);
				if (clip === 'sdf1_alarm') soundPendingAlarm();
			});
	}

	fetchClip('sdf1_alarm');

	/**
	 * Plays an alarm asked for before it could be: its clip still decoding,
	 * or the context still starting after the launch press. Joined where it
	 * would be by now, if that is not too late.
	 */
	function soundPendingAlarm() {
		if (pendingAlarm === null || !ctx || ctx.state !== 'running' || !buffers.has('sdf1_alarm'))
			return;
		const late = Math.max(0, (now() - pendingAlarm) / 1000);
		pendingAlarm = null;
		if (late <= ALARM_LATE_S) soundAlarmTwice(late);
	}

	/**
	 * The SDF-1's alarm always sounds twice running (David, #390): the clip,
	 * then again the moment it ends, scheduled on the context's clock so there
	 * is no gap and no overlap. `late` joins the first play where it would be.
	 */
	function soundAlarmTwice(late: number) {
		const first = playUse('alarm', { offset: late });
		const buffer = buffers.get('sdf1_alarm');
		if (!first || !buffer || !ctx) return;
		for (let i = 1; i < ALARM_PLAYS; i++)
			playUse('alarm', { at: ctx.currentTime + Math.max(0, i * buffer.duration - late) });
	}

	/** Plays the use's next clip; null if it has not decoded yet (late is worse than none). */
	function playUse(
		use: FilmUseName,
		{
			scale = 1,
			rate = 1,
			offset: from,
			pan = 0,
			to = HEARD_NEAR.has(use) ? (near ?? out) : out,
			clip: given,
			gain: fixed,
			at,
			duration: asked,
			lowpass
		}: {
			/** When to start, context time; now if absent or past. */
			at?: number;
			/** Seconds of the clip to play from `offset`; to its sound's end (clipEnd) if absent. */
			duration?: number;
			/** A gain to play at instead of the use's, before the `?film=` trim. */
			gain?: number;
			scale?: number;
			rate?: number;
			offset?: number;
			pan?: number;
			to?: AudioNode | null;
			clip?: FilmClip;
			/** A low-pass corner (Hz) the clip plays through (a pod's heavy step, #647); absent, none. */
			lowpass?: number;
		} = {}
	): Voice | null {
		const spec = set.uses[use];
		const turn = turns.get(use) ?? 0;
		const clip = given ?? spec.clips[nextVariant(spec.clips, turn)];
		if (!clip) return null; // nothing plays here in this set (#728)
		const buffer = buffers.get(clip);
		if (!ctx || !to || !buffer || ctx.state !== 'running') return null;
		// Past the silence a clip opens on, and short of a second sound it runs on into (#728).
		const offset = from ?? clipStart(clip);
		const end = clipEnd(clip);
		const duration =
			asked ?? (end < FILM_CLIPS[clip].seconds ? Math.max(0, end - offset) : undefined);
		turns.set(use, turn + 1);
		lastPlayed.set(use, clip);
		const gain = (fixed ?? filmGain(clip, spec.lufs) * scale) * level;
		if (!(gain > 0)) return null;
		const t = Math.max(ctx.currentTime, at ?? 0);
		const seconds = Math.max(0, Math.min(duration ?? Infinity, buffer.duration - offset)) / rate;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.value = rate;
		// The clips are cut hard at both ends: fade them, or each one clicks.
		const env = ctx.createGain();
		env.gain.value = 0;
		env.gain.setValueAtTime(0, t);
		env.gain.linearRampToValueAtTime(gain, t + FILM_FADE_IN_S);
		const fadeOut = Math.max(t + FILM_FADE_IN_S, t + seconds - FILM_FADE_OUT_S);
		env.gain.setValueAtTime(gain, fadeOut);
		env.gain.linearRampToValueAtTime(0, t + seconds);
		const filter =
			lowpass !== undefined && lowpass > 0 && typeof ctx.createBiquadFilter === 'function'
				? ctx.createBiquadFilter()
				: null;
		if (filter) {
			filter.type = 'lowpass';
			filter.frequency.value = lowpass!;
			filter.Q.value = Math.SQRT1_2;
			source.connect(filter);
			filter.connect(env);
		} else source.connect(env);
		const panner =
			pan !== 0 && typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		if (panner) {
			panner.pan.value = pan;
			env.connect(panner);
			panner.connect(to);
		} else env.connect(to);
		const voice = { source, env };
		live.add(voice);
		source.onended = () => {
			source.disconnect();
			filter?.disconnect();
			env.disconnect();
			panner?.disconnect();
			live.delete(voice);
			if (ignition === voice) ignition = null;
			if (folding === voice) folding = null;
			if (alertVoice === voice) alertVoice = null;
			gunVoices.delete(voice);
			foeVoices.delete(voice);
		};
		if (duration === undefined) source.start(t, offset);
		else source.start(t, offset, duration);
		counts[use]++;
		return voice;
	}

	function fade(voice: Voice, seconds: number) {
		if (!ctx) return;
		const t = ctx.currentTime;
		const param = voice.env.gain;
		param.cancelScheduledValues(t);
		param.setValueAtTime(param.value, t);
		param.setTargetAtTime(0, t, seconds / 3);
		voice.source.stop(t + seconds * 2);
	}

	function wantFootsteps(clip: FilmClip = footstep) {
		footClips.add(clip);
		footstepsWanted = true;
		void fetchClip(clip);
		startFootsteps();
	}

	return {
		attach(c, world, ambience, blow, master) {
			ctx = c;
			out = world;
			far = ambience;
			own = blow ?? null;
			near = master ?? null;
			for (const clip of setClips(set)) {
				if (clip === footstep) continue;
				decodeClip(c, clip).catch((error: unknown) =>
					console.warn(`Film sound ${clip} unavailable:`, error)
				);
			}
			startFootsteps();
		},
		frame(boost, dtMs, battleOn = true) {
			soundPendingAlarm();
			const step = stepBurner(burner, boost, dtMs);
			burner = step.state;
			if (step.ignite) ignition = playUse('boost');
			if (step.release && ignition) {
				fade(ignition, BURNER_RELEASE_S);
				ignition = null;
			}
			if (!battleOn || options.ambience === null || !ctx || ctx.state !== 'running') return;
			const next = scheduleBattle(battle, dtMs, random);
			battle = next.state;
			const shot = next.shot;
			if (shot) {
				const use = FILM_USES.battleBlast.clips.some((c) => c === shot.clip)
					? 'battleBlast'
					: 'battleGun';
				playUse(use, {
					clip: shot.clip,
					gain: shot.gain * options.ambience,
					pan: shot.pan,
					rate: shot.rate,
					to: far
				});
			}
		},
		alarm() {
			pendingAlarm = now();
			soundPendingAlarm();
		},
		transform() {
			playUse('transform');
		},
		fold(ms, of) {
			if (folding) fade(folding, FILM_FADE_OUT_S);
			const [clip] = set.uses.transform.clips;
			if (!clip) return;
			const [from, to] = [clipStart(clip), Math.min(clipEnd(clip), FOLD_UNTIL_S)];
			const rate = ((to - from) * 1000) / of;
			const duration = ((to - from) * ms) / of;
			folding = playUse('transform', { clip, rate, offset: to - duration, duration });
		},
		stopFold() {
			if (!folding) return;
			fade(folding, FILM_FADE_OUT_S);
			folding = null;
		},
		takeoff() {
			playUse('takeoff');
		},
		exit() {
			playUse('exit');
		},
		hop(strength = 1) {
			playUse('hop', { scale: strength });
		},
		gear() {
			playUse('gear');
		},
		wantFootsteps,
		footfall(strength, landing) {
			// A step before the clip is in is lost, but it asks for the clip: the next ones sound.
			wantFootsteps();
			playUse('footfall', {
				scale: Math.max(0, Math.min(1, strength)),
				clip: footstep,
				offset: set.footstep.from,
				rate: landing ? LANDING_RATE : 1
			});
		},
		kill() {
			playUse('kill', { to: own ?? out });
		},
		breachTorn() {
			playUse('breachBlast');
			// Asked for like any alarm: a context still starting sounds it once it runs.
			pendingAlarm = now();
			soundPendingAlarm();
		},
		missileBurst() {
			if (!ctx) return;
			const t = ctx.currentTime;
			if (t - lastBurst < BURST_GAP_MS / 1000) return;
			lastBurst = t;
			const [lo, hi] = BURST_RATES;
			burstTurn = (burstTurn + 7) % 10;
			playUse('missileBurst', { rate: lo + ((hi - lo) * burstTurn) / 9 });
		},
		carBlast(scale, pan) {
			if (!(scale > 0)) return;
			playUse('carBlast', { scale: Math.min(1, scale), pan: Math.max(-1, Math.min(1, pan)) });
		},
		shutterSlam(scale, pan) {
			if (!(scale > 0)) return;
			playUse('shutterSlam', { scale: Math.min(1, scale), pan: Math.max(-1, Math.min(1, pan)) });
		},
		buildingBlast(scale, pan) {
			if (!(scale > 0)) return;
			playUse('buildingBlast', {
				scale: Math.min(1, scale),
				pan: Math.max(-1, Math.min(1, pan))
			});
		},
		discInsert(scale, pan) {
			if (!(scale > 0)) return;
			playUse('discInsert', { scale: Math.min(1, scale), pan: Math.max(-1, Math.min(1, pan)) });
		},
		liftChime(scale, pan) {
			if (!(scale > 0)) return;
			playUse('liftChime', { scale: Math.min(1, scale), pan: Math.max(-1, Math.min(1, pan)) });
		},
		tramChime(scale, pan) {
			if (!(scale > 0)) return;
			playUse('tramChime', { scale: Math.min(1, scale), pan: Math.max(-1, Math.min(1, pan)) });
		},
		hangarLift(scale, pan) {
			if (!(scale > 0)) return;
			playUse('hangarLift', { scale: Math.min(1, scale), pan: Math.max(-1, Math.min(1, pan)) });
		},
		alert(scale = 1, pan = 0) {
			if (!(scale > 0)) return;
			if (alertVoice) {
				fade(alertVoice, 0.04);
				alertVoice = null;
			}
			alertVoice = playUse('alert', {
				scale: Math.min(1, scale),
				pan: Math.max(-1, Math.min(1, pan))
			});
		},
		gun(firing) {
			if (!firing) {
				for (const voice of gunVoices) fade(voice, PLAYER_GUN.releaseS);
				gunVoices.clear();
				gunNext = null;
				return;
			}
			if (!ctx || ctx.state !== 'running') return;
			const now = ctx.currentTime;
			// A gap (the tab slept, a take did not decode) starts the fire over now.
			if (gunNext !== null && gunNext < now - PLAYER_GUN.leadS) gunNext = null;
			while (gunNext === null || gunNext <= now + PLAYER_GUN.leadS) {
				const take = set.gunTakes[gunTurn % set.gunTakes.length]!;
				const length = take.to - take.from;
				const at = gunNext ?? now;
				gunTurn++;
				const voice = playUse('playerGun', {
					clip: take.clip,
					offset: take.from,
					duration: length,
					at
				});
				if (!voice) return;
				gunVoices.add(voice);
				gunNext = at + length - PLAYER_GUN.overlapS;
			}
		},
		foes(plays, lowPower) {
			// A pod's footfall (#448) asks for its footstep, as the Veritech's own feet do.
			for (const p of plays) if (p.kind === 'step' || p.kind === 'mateStep') wantFootsteps(p.clip);
			for (const play of plays) {
				const mine = [...foeVoices].filter(([, v]) => v.kind === play.kind);
				const cap = VOICES[play.kind][lowPower ? 'lowPower' : 'desktop'];
				const letGo = admitVoice(
					mine.map(([, v]) => v.gain),
					play.gain,
					cap
				);
				if (letGo === null) continue;
				if (letGo >= 0) {
					const [quietest] = mine[letGo]!;
					foeVoices.delete(quietest);
					fade(quietest, 0.04);
				}
				const voice = playUse(USE[play.kind], {
					clip: play.clip,
					gain: play.gain,
					pan: play.pan,
					rate: play.rate,
					offset: play.offset,
					...(play.duration === undefined ? {} : { duration: play.duration }),
					...(play.lowpass === undefined ? {} : { lowpass: play.lowpass })
				});
				if (voice) foeVoices.set(voice, { kind: play.kind, gain: play.gain });
			}
		},
		hullEcho({ of, level: share, pan, cutoffHz, rate }) {
			const clip = lastPlayed.get(of) ?? set.uses[of].clips[0];
			if (clip) playUse('hullEcho', { clip, scale: share, pan, lowpass: cutoffHz, rate });
		},
		stop() {
			pendingAlarm = null;
			lastPlayed.clear();
			gunVoices.clear();
			foeVoices.clear();
			gunNext = null;
			for (const voice of live) fade(voice, 0.05);
			ignition = null;
			alertVoice = null;
		},
		plays: () => ({ ...counts })
	};
}
