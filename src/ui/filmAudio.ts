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
import { BURST_GAP_MS, BURST_RATES } from '../core/audio/missile';
import { FOE_SOUND, admitVoice, type FoePlay, type FoeSoundKind } from '../core/audio/foes';
import {
	ALARM_PLAYS,
	BATTLE_IDLE,
	BURNER_IDLE,
	BURNER_RELEASE_S,
	FILM_CLIP_NAMES,
	FILM_FADE_IN_S,
	FILM_FADE_OUT_S,
	FILM_USES,
	FOOTSTEP_OFFSET,
	PLAYER_GUN,
	LANDING_RATE,
	filmGain,
	nextVariant,
	scheduleBattle,
	stepBurner,
	type FilmClip,
	type FilmUseName
} from '../core/audio/film';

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
		sdf1_alarm: { ogg: alarmOgg, aac: alarmAac }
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
	/** `?film=<dB>`: a trim on all ten. */
	readonly level: number;
	/** The battle ambience's trim (`?ambience=`), or null when it is off: then no distant fire. */
	readonly ambience: number | null;
	/** Whether Guardian is in this run (#218): only then is the footstep fetched (#310). */
	readonly footsteps: boolean;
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
	/** Every frame: whether boost is held, and the frame time. Boost's ignition, and the battle's distant fire. */
	frame(boost: boolean, dtMs: number): void;
	/** The SDF-1's alarm (core/audio/film alarmDue). */
	alarm(): void;
	/** A transform press: Guardian or Battloid, either way (core/audio/film formChanged). */
	transform(): void;
	/** The landing gear starts to move (core/audio/film gearTurned). */
	gear(): void;
	/**
	 * Guardian is in the run now (the city's arrival, #302): fetch the footstep
	 * if it is not yet. Called again, it does nothing; a footfall asks too.
	 */
	wantFootsteps(): void;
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
	foes(plays: readonly FoePlay[], lowPower: boolean): void;
	/** A restart: whatever still sounds falls away. */
	stop(): void;
}

export interface FilmAudio extends FilmControls {
	/**
	 * Inside the engine's graph build: from here clips play into `out` (the
	 * engine's master, after which the mute sits), the battle's distant fire
	 * into `far` (the ambience's low-pass, so it is as far off as the bed),
	 * the killing blow into `own` (#637: past the MIA hush), else into `out`.
	 */
	attach(ctx: AudioContext, out: AudioNode, far: AudioNode, own?: AudioNode): void;
	/** How many times each use has started a clip, for the audio check. */
	plays(): Readonly<Record<FilmUseName, number>>;
}

/**
 * A late alarm still plays if it is no later than this on the run's clock,
 * joined where it would be: it is 3.5 s long, and the deck beat it sounds
 * over is 4 s.
 */
const ALARM_LATE_S = 2;

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
}

/**
 * David's ten film clips (#310), on the engine's context and master so the one
 * Sound mute, the hidden-tab suspend and the audio check's bus all cover them.
 * The alarm is fetched at once (it sounds on the deck, a beat after the launch
 * press); the rest when the context is made at the launch press, and the
 * footstep only where Guardian is (#310: lazy where not needed at boot).
 */
export function createFilmAudio(deps: FilmDeps, options: FilmOptions): FilmAudio {
	const { load, ogg } = deps;
	const random = options.random ?? Math.random;
	const now = options.now ?? (() => performance.now());
	const level = options.level;
	const fetched = new Map<FilmClip, Promise<ArrayBuffer>>();
	const buffers = new Map<FilmClip, AudioBuffer>();
	const counts = Object.fromEntries(Object.keys(FILM_USES).map((use) => [use, 0])) as Record<
		FilmUseName,
		number
	>;
	const turns = new Map<FilmUseName, number>();
	const live = new Set<Voice>();
	let ctx: AudioContext | null = null;
	let out: AudioNode | null = null;
	let far: AudioNode | null = null;
	let own: AudioNode | null = null;
	let burner = BURNER_IDLE;
	let ignition: Voice | null = null;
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
	const foeVoices = new Map<Voice, { kind: FoeSoundKind; gain: number }>();
	/** The footstep is wanted: Guardian is in the run, from boot or since the arrival. */
	let footstepsWanted = options.footsteps;
	let footstepsStarted = false;

	/** Fetches and decodes the footstep once, as soon as there is a context to decode on. */
	function startFootsteps() {
		if (!footstepsWanted || footstepsStarted || !ctx) return;
		footstepsStarted = true;
		decodeClip(ctx, 'mech_footstep').catch((error: unknown) => {
			footstepsStarted = false;
			fetched.delete('mech_footstep');
			console.warn('Film sound mech_footstep unavailable:', error);
		});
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
			offset = 0,
			pan = 0,
			to = out,
			clip: given,
			gain: fixed,
			at,
			duration,
			lowpass
		}: {
			/** When to start, context time; now if absent or past. */
			at?: number;
			/** Seconds of the clip to play from `offset`; to its end if absent. */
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
		const spec = FILM_USES[use];
		const turn = turns.get(use) ?? 0;
		const clip = given ?? spec.clips[nextVariant(spec.clips, turn)]!;
		const buffer = buffers.get(clip);
		if (!ctx || !to || !buffer || ctx.state !== 'running') return null;
		turns.set(use, turn + 1);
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

	function wantFootsteps() {
		footstepsWanted = true;
		startFootsteps();
	}

	return {
		attach(c, master, ambience, blow) {
			ctx = c;
			out = master;
			far = ambience;
			own = blow ?? null;
			for (const clip of FILM_CLIP_NAMES) {
				if (clip === 'mech_footstep') continue;
				decodeClip(c, clip).catch((error: unknown) =>
					console.warn(`Film sound ${clip} unavailable:`, error)
				);
			}
			startFootsteps();
		},
		frame(boost, dtMs) {
			soundPendingAlarm();
			const step = stepBurner(burner, boost, dtMs);
			burner = step.state;
			if (step.ignite) ignition = playUse('boost');
			if (step.release && ignition) {
				fade(ignition, BURNER_RELEASE_S);
				ignition = null;
			}
			if (options.ambience === null || !ctx || ctx.state !== 'running') return;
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
		gear() {
			playUse('gear');
		},
		wantFootsteps,
		footfall(strength, landing) {
			// A step before the clip is in is lost, but it asks for the clip: the next ones sound.
			wantFootsteps();
			playUse('footfall', {
				scale: Math.max(0, Math.min(1, strength)),
				offset: FOOTSTEP_OFFSET,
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
				const take = PLAYER_GUN.takes[gunTurn % PLAYER_GUN.takes.length]!;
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
			// A pod's footfall (#448) asks for the footstep, as the Veritech's own feet do.
			if (plays.some((p) => p.kind === 'step')) wantFootsteps();
			for (const play of plays) {
				const mine = [...foeVoices].filter(([, v]) => v.kind === play.kind);
				const cap = FOE_SOUND[play.kind].voices[lowPower ? 'lowPower' : 'desktop'];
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
				const use =
					play.kind === 'gun' ? 'foeGun' : play.kind === 'step' ? 'foeStep' : 'foeActuator';
				const voice = playUse(use, {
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
		stop() {
			pendingAlarm = null;
			gunVoices.clear();
			foeVoices.clear();
			gunNext = null;
			for (const voice of live) fade(voice, 0.05);
			ignition = null;
		},
		plays: () => ({ ...counts })
	};
}
