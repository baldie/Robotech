import shieldOgg from '../../assets/audio/sfx/shield_hit.ogg?url';
import shieldAac from '../../assets/audio/sfx/shield_hit.m4a?url';
import blipOgg from '../../assets/audio/sfx/radar_blip.ogg?url';
import blipAac from '../../assets/audio/sfx/radar_blip.m4a?url';
import overheatOgg from '../../assets/audio/sfx/gun_barrel_overheat.ogg?url';
import overheatAac from '../../assets/audio/sfx/gun_barrel_overheat.m4a?url';
import earthOverheatOgg from '../../assets/audio/sfx/earth_gun_overheat.ogg?url';
import earthOverheatAac from '../../assets/audio/sfx/earth_gun_overheat.m4a?url';
import dryOgg from '../../assets/audio/sfx/trigger_pulled_but_not_cooled.ogg?url';
import dryAac from '../../assets/audio/sfx/trigger_pulled_but_not_cooled.m4a?url';
import emptyOgg from '../../assets/audio/sfx/empty_missiles.ogg?url';
import emptyAac from '../../assets/audio/sfx/empty_missiles.m4a?url';
import suitOgg from '../../assets/audio/sfx/suit_button.ogg?url';
import suitAac from '../../assets/audio/sfx/suit_button.m4a?url';
import warnOgg from '../../assets/audio/sfx/veritech_damage_warning.ogg?url';
import warnAac from '../../assets/audio/sfx/veritech_damage_warning.m4a?url';
import { barrierHitDue, barrierHitGain } from '../core/audio/barrier';
import { damageWarningGain } from '../core/audio/damageWarning';
import { emptyMissilesGain } from '../core/audio/emptyMissiles';
import { suitButtonGain } from '../core/audio/suitButton';
import { overheatGain } from '../core/audio/overheat';
import { BLIP, CHIME, shieldHitDue, shieldHitGain } from '../core/audio/shield';
import type { AudioLevel, EngineAudioDeps, Sfx } from './engineAudio';
import { masterLevel, MIA_HUSH_TAU } from '../core/audio/miaHush';
import { createDuck, type Duck } from './duck';
import { preferPlaybackSession } from './audioSession';
import { playBarrierCrackle } from './barrierAudio';
import { playBlaster } from './blasterAudio';
import { createGather } from './gatherAudio';
import { playSting } from './sting';

/** The shield's hit sound (#190), driven by the same launch press and mute as the engine. */
export interface ShieldAudio extends Sfx {
	/**
	 * The shield absorbed a hit (core/collision/shield touchShield, strikeShield)
	 * of `strength`, 0-1: David's shield_hit (#720). One within
	 * SHIELD_HIT_GAP_S of the last is dropped, so rapid fire does not stack.
	 */
	hit(strength: number): void;
	/**
	 * The machine's damage warning (#1269, core/death/alarm decides when):
	 * David's veritech_damage_warning, played once, whole. Asked for while one
	 * still sounds, nothing: never two voices at once.
	 */
	warn(): void;
	/** A protoculture pickup (#361): a short two-note chime. */
	chime(): void;
	/** Protoculture flown to the pilot (#3436), a canister or a droplet: many at once are one rising sound (ui/gatherAudio). */
	gather(can: boolean): void;
	/** The protoculture radar's blip (#415): David's radar_blip, once. */
	blip(): void;
	/** The gun pod ran fully out (#799): David's gun_barrel_overheat, once. */
	overheat(): void;
	/** Earth's hand blaster, saddle gun or armour gun overheated (#3451): David's earth_gun_overheat, once. */
	earthOverheat(): void;
	/** The trigger pulled while the pod cools (#799): David's trigger_pulled_but_not_cooled, once. */
	dry(): void;
	/** The pilot's hand blaster fires (#2896): synthesised (ui/blasterAudio). */
	blaster(): void;
	/** A missile press with the bay empty (#989): David's empty_missiles, once. */
	emptyMissiles(): void;
	/** The suit's radar button pressed on foot (#1158): David's suit_button, once. */
	suitButton(): void;
	/**
	 * A Zentraedi or Invid has spotted you (#449, #3692): the sting, synthesised
	 * (ui/sting). David's clip replaced it (#1007, core/audio/film alertSound);
	 * it plays only under `?alertsfx=off`, `?newsfx=off` or `?film=off`.
	 */
	sting(scale?: number): void;
	/**
	 * A Zentraedi bolt splashed against the SDF-1's pinpoint barrier (#2141):
	 * a quiet, distance-attenuated discharge crackle and low thump, rate-limited
	 * to one voice per burst (BARRIER_HIT_GAP_S).
	 */
	barrierHit(distance: number): void;
	/** Cuts whatever is still sounding: a restart (#232 review). */
	stop(): void;
	/** MIA (#637, core/audio/miaHush): true fades it all out in about 150 ms and starts nothing new; false brings it back. */
	hush(hushed: boolean): void;
	/** The world is covered (#3304, src/ui/worldCover.ts): true silences it and starts nothing new, until the picture shows. */
	cover(covered: boolean): void;
	/** Once a frame (#4164): down to `level` (0 to 1) under the Regis's voice, and back up. */
	duck(level: number): void;
}

/**
 * What the headless audio check (#241, tools/release/audio-check.ts) reads as
 * `window.__robotechShield`: the shield has its own context, so it is not on
 * the engine's probe. Reading costs nothing until level() is first called.
 */
export interface ShieldProbe {
	/** Built URLs of the hit in both codecs, by file name, so the check can decode them. */
	readonly files: Readonly<Record<string, string>>;
	/** 'none' before the launch press, 'refused' if the browser would not make one, else the context's state. */
	state(): string;
	/** The codec the hit decoded in, once it has. */
	codec(): 'ogg' | 'aac' | null;
	/** How many hits have started playing. */
	hits(): number;
	/**
	 * The master gain, which the mute takes to 0; null before the graph exists.
	 * Chromium runs the glide only while a hit plays through it: read it then.
	 */
	gain(): number | null;
	/**
	 * The latest ~0.7 s of the shield's master, after the mute; null before
	 * the graph exists. Long, so a slow main thread reading it now and then
	 * still catches a hit.
	 */
	level(): AudioLevel | null;
}

declare global {
	interface Window {
		__robotechShield?: ShieldProbe;
	}
}

export type ShieldAudioDeps = Pick<
	EngineAudioDeps,
	'createContext' | 'load' | 'ogg' | 'doc' | 'preparePlayback'
> & {
	/** Hands out the probe for the headless audio check. */
	expose?: (probe: ShieldProbe) => void;
};

/**
 * Seconds a sounding hit takes to fall away when the next one starts: a scrape
 * retriggers every 250 ms and fire faster, and the 0.7 s strike would
 * otherwise pile up.
 */
const CUT = 0.06;

function browserDeps(): ShieldAudioDeps | null {
	if (typeof AudioContext === 'undefined') return null;
	return {
		createContext: () => new AudioContext(),
		load: async (url) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return response.arrayBuffer();
		},
		ogg: new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '',
		doc: document,
		expose: (probe) => (window.__robotechShield = probe),
		preparePlayback: () => preferPlaybackSession(navigator)
	};
}

/** Several sounds as one, for the music's launch press and mute (src/ui/music.ts). */
export function chainSfx(...all: Sfx[]): Sfx {
	return {
		resume: () => all.forEach((sfx) => sfx.resume()),
		setMuted: (muted) => all.forEach((sfx) => sfx.setMuted(muted))
	};
}

const silent: ShieldAudio = {
	resume() {},
	setMuted() {},
	hit() {},
	warn() {},
	chime() {},
	gather() {},
	blip() {},
	overheat() {},
	earthOverheat() {},
	dry() {},
	blaster() {},
	emptyMissiles() {},
	suitButton() {},
	sting() {},
	barrierHit() {},
	stop() {},
	hush() {},
	cover() {},
	duck() {}
};

/**
 * The shield hit's one-shot. Kept out of src/ui/engineAudio.ts, with its own
 * small context, so the two can change apart; it follows the same rules: the
 * file loads at once, the context is made on the launch press (resume), the
 * mute and a hidden tab silence it, and a refused context plays nothing.
 * `on` false (`?shield=off`) makes nothing.
 */
export function createShieldAudio(
	on: boolean,
	deps: ShieldAudioDeps | null = browserDeps()
): ShieldAudio {
	if (!on || !deps) return silent;
	const { createContext, load, ogg, doc } = deps;
	const file = load(ogg ? shieldOgg : shieldAac);
	file.catch(() => {}); // reported once the context exists
	// David's radar blip (#415): loaded with the hit, decoded the same way.
	const blipFile = load(ogg ? blipOgg : blipAac);
	blipFile.catch(() => {});
	let blipBuffer: AudioBuffer | null = null;
	// David's gun overheat sounds (#799, #3451): loaded with the hit, decoded the same way.
	const overheatFile = load(ogg ? overheatOgg : overheatAac);
	overheatFile.catch(() => {});
	const earthOverheatFile = load(ogg ? earthOverheatOgg : earthOverheatAac);
	earthOverheatFile.catch(() => {});
	const dryFile = load(ogg ? dryOgg : dryAac);
	dryFile.catch(() => {});
	let overheatBuffer: AudioBuffer | null = null;
	let earthOverheatBuffer: AudioBuffer | null = null;
	let dryBuffer: AudioBuffer | null = null;
	// David's out-of-missiles click (#989): loaded with the hit, decoded the same way.
	const emptyFile = load(ogg ? emptyOgg : emptyAac);
	emptyFile.catch(() => {});
	let emptyBuffer: AudioBuffer | null = null;
	// David's suit radar button (#1158): loaded with the hit, decoded the same way.
	const suitFile = load(ogg ? suitOgg : suitAac);
	suitFile.catch(() => {});
	let suitBuffer: AudioBuffer | null = null;
	// David's damage warning (#1269): loaded with the hit, decoded the same way.
	const warnFile = load(ogg ? warnOgg : warnAac);
	warnFile.catch(() => {});
	let warnBuffer: AudioBuffer | null = null;
	let ctx: AudioContext | null = null;
	let master: GainNode | null = null;
	let ducked: Duck | null = null;
	let buffer: AudioBuffer | null = null;
	let muted = false;
	/** MIA (#637): the master is down with the mute, and nothing new starts. */
	let hushed = false;
	/** The world is covered (#3304): down as for MIA. */
	let covered = false;
	const quiet = () => hushed || covered;
	let refused = false;
	/** The hit still sounding, to cut when the next one starts. */
	let last: GainNode | null = null;
	/** Every sounding buffer voice (hit, damage warning, overheat, clicks, blip), to cut on restart (#3792). */
	const live = new Set<{ source: AudioBufferSourceNode; voice: GainNode }>();
	/** When the warning sounding now ends (context seconds): one voice at a time (#1173). */
	let warnUntil = -Infinity;
	/** When the last hit started (context seconds): the guard against rapid fire (#720). */
	let lastAt: number | null = null;
	/** When the last barrier crackle started (context seconds): one voice per burst (#2141). */
	let lastBarrierAt: number | null = null;
	let codec: 'ogg' | 'aac' | null = null;
	let hits = 0;
	let analyser: AnalyserNode | null = null;
	let samples: Float32Array<ArrayBuffer> | null = null;

	function build(c: AudioContext) {
		master = c.createGain();
		master.gain.value = masterLevel(muted, quiet());
		ducked = createDuck(c, c.destination);
		master.connect(ducked.input);
		// If the codec canPlayType chose will not load or decode, try the other once.
		void file
			.then((data) => c.decodeAudioData(data))
			.then(
				(decoded) => ({ decoded, codec: ogg ? ('ogg' as const) : ('aac' as const) }),
				() =>
					load(ogg ? shieldAac : shieldOgg)
						.then((data) => c.decodeAudioData(data))
						.then((decoded) => ({ decoded, codec: ogg ? ('aac' as const) : ('ogg' as const) }))
			)
			.then((got) => {
				buffer = got.decoded;
				codec = got.codec;
			})
			.catch((error: unknown) => console.warn('Shield sound unavailable:', error));
		void blipFile
			.then((data) => c.decodeAudioData(data))
			.catch(() => load(ogg ? blipAac : blipOgg).then((data) => c.decodeAudioData(data)))
			.then((decoded) => {
				blipBuffer = decoded;
			})
			.catch((error: unknown) => console.warn('Radar blip unavailable:', error));
		void overheatFile
			.then((data) => c.decodeAudioData(data))
			.catch(() => load(ogg ? overheatAac : overheatOgg).then((data) => c.decodeAudioData(data)))
			.then((decoded) => {
				overheatBuffer = decoded;
			})
			.catch((error: unknown) => console.warn('Gun overheat sound unavailable:', error));
		void earthOverheatFile
			.then((data) => c.decodeAudioData(data))
			.catch(() =>
				load(ogg ? earthOverheatAac : earthOverheatOgg).then((data) => c.decodeAudioData(data))
			)
			.then((decoded) => {
				earthOverheatBuffer = decoded;
			})
			.catch((error: unknown) => console.warn('Earth gun overheat sound unavailable:', error));
		void dryFile
			.then((data) => c.decodeAudioData(data))
			.catch(() => load(ogg ? dryAac : dryOgg).then((data) => c.decodeAudioData(data)))
			.then((decoded) => {
				dryBuffer = decoded;
			})
			.catch((error: unknown) => console.warn('Trigger-click sound unavailable:', error));
		void emptyFile
			.then((data) => c.decodeAudioData(data))
			.catch(() => load(ogg ? emptyAac : emptyOgg).then((data) => c.decodeAudioData(data)))
			.then((decoded) => {
				emptyBuffer = decoded;
			})
			.catch((error: unknown) => console.warn('Empty-missiles sound unavailable:', error));
		void suitFile
			.then((data) => c.decodeAudioData(data))
			.catch(() => load(ogg ? suitAac : suitOgg).then((data) => c.decodeAudioData(data)))
			.then((decoded) => {
				suitBuffer = decoded;
			})
			.catch((error: unknown) => console.warn('Suit button sound unavailable:', error));
		void warnFile
			.then((data) => c.decodeAudioData(data))
			.catch(() => load(ogg ? warnAac : warnOgg).then((data) => c.decodeAudioData(data)))
			.then((decoded) => {
				warnBuffer = decoded;
			})
			.catch((error: unknown) => console.warn('Damage warning sound unavailable:', error));
	}

	/** One of David's one-shot files, once, at its level (#799, #989, #1269); not ready, or muted, nothing. */
	function once(buffer: AudioBuffer | null, gain: number) {
		if (!ctx || !master || !buffer || muted || quiet()) return;
		const voice = ctx.createGain();
		voice.gain.value = gain;
		voice.connect(master);
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.connect(voice);
		const playing = { source, voice };
		source.onended = () => {
			source.disconnect();
			voice.disconnect();
			live.delete(playing);
		};
		source.start(ctx.currentTime);
		live.add(playing);
	}

	doc.addEventListener('visibilitychange', () => {
		if (!ctx) return;
		void (doc.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
	});

	deps.expose?.({
		files: {
			'shield_hit.ogg': shieldOgg,
			'shield_hit.m4a': shieldAac,
			'radar_blip.ogg': blipOgg,
			'radar_blip.m4a': blipAac,
			'gun_barrel_overheat.ogg': overheatOgg,
			'gun_barrel_overheat.m4a': overheatAac,
			'earth_gun_overheat.ogg': earthOverheatOgg,
			'earth_gun_overheat.m4a': earthOverheatAac,
			'trigger_pulled_but_not_cooled.ogg': dryOgg,
			'trigger_pulled_but_not_cooled.m4a': dryAac,
			'empty_missiles.ogg': emptyOgg,
			'empty_missiles.m4a': emptyAac,
			'suit_button.ogg': suitOgg,
			'suit_button.m4a': suitAac,
			'veritech_damage_warning.ogg': warnOgg,
			'veritech_damage_warning.m4a': warnAac
		},
		state: () => (refused ? 'refused' : (ctx?.state ?? 'none')),
		codec: () => codec,
		hits: () => hits,
		gain: () => master?.gain.value ?? null,
		level() {
			if (!ctx || !master) return null;
			if (!analyser) {
				analyser = ctx.createAnalyser();
				analyser.fftSize = 32768;
				master.connect(analyser);
			}
			if (samples?.length !== analyser.fftSize) samples = new Float32Array(analyser.fftSize);
			analyser.getFloatTimeDomainData(samples);
			let peak = 0,
				sum = 0,
				finite = true;
			for (const x of samples) {
				if (!Number.isFinite(x)) finite = false;
				else {
					peak = Math.max(peak, Math.abs(x));
					sum += x * x;
				}
			}
			return { peak, rms: Math.sqrt(sum / samples.length), finite };
		}
	});

	let gathering: ReturnType<typeof createGather> | null = null;
	/** Soft sine notes, one after another (the pickup chime): synthesised, no file. */
	function notes(spec: {
		readonly notes: readonly number[];
		gain: number;
		gap: number;
		ring: number;
	}) {
		if (!ctx || !master || muted || quiet()) return;
		const t = ctx.currentTime;
		spec.notes.forEach((hz, i) => {
			const at = t + i * spec.gap;
			const voice = ctx!.createGain();
			voice.gain.value = 0;
			voice.gain.setValueAtTime(0, at);
			voice.gain.linearRampToValueAtTime(spec.gain, at + 0.008);
			voice.gain.exponentialRampToValueAtTime(0.0005, at + spec.ring);
			voice.connect(master!);
			const tone = ctx!.createOscillator();
			tone.type = 'sine';
			tone.frequency.value = hz;
			tone.connect(voice);
			tone.onended = () => {
				tone.disconnect();
				voice.disconnect();
			};
			tone.start(at);
			tone.stop(at + spec.ring + 0.02);
		});
	}

	return {
		resume() {
			if (refused) return;
			if (!ctx) {
				try {
					deps.preparePlayback?.();
				} catch {
					// A courtesy; the sound plays either way.
				}
				try {
					ctx = createContext();
				} catch (error) {
					refused = true;
					console.warn('Shield sound unavailable:', error);
					return;
				}
				build(ctx);
			}
			if (ctx.state !== 'running' && !doc.hidden) void ctx.resume().catch(() => {});
		},
		setMuted(value) {
			muted = value;
			if (ctx && master)
				master.gain.setTargetAtTime(masterLevel(muted, quiet()), ctx.currentTime, 0.02);
		},
		hush(value) {
			if (value === hushed) return;
			hushed = value;
			if (ctx && master) {
				master.gain.setTargetAtTime(masterLevel(muted, quiet()), ctx.currentTime, MIA_HUSH_TAU);
			}
		},
		cover(value) {
			if (value === covered) return;
			covered = value;
			if (ctx && master)
				master.gain.setTargetAtTime(masterLevel(muted, quiet()), ctx.currentTime, MIA_HUSH_TAU);
		},
		duck: (level) => ducked?.to(level),
		stop() {
			if (ctx) {
				const t = ctx.currentTime;
				for (const playing of live) {
					playing.voice.gain.setTargetAtTime(0, t, CUT / 3);
					playing.source.stop(t + CUT * 2);
				}
			}
			live.clear();
			last = null;
			warnUntil = -Infinity;
			lastAt = null;
			lastBarrierAt = null;
		},
		warn() {
			// David's file, once and whole (#1269); before it is ready, or muted, nothing.
			if (!ctx || !master || !warnBuffer || muted || quiet()) return;
			const t = ctx.currentTime;
			// One warning voice at a time (#1173): asked for again while it sounds, nothing.
			if (t < warnUntil) return;
			warnUntil = t + warnBuffer.duration;
			once(warnBuffer, damageWarningGain());
		},
		chime() {
			// Synthesised, so no audio file: two soft sine notes, a fifth apart.
			notes(CHIME);
		},
		gather(can) {
			if (!ctx || !master || muted || quiet()) return;
			gathering ??= createGather(ctx, master);
			gathering(ctx.currentTime, can);
		},
		overheat() {
			once(overheatBuffer, overheatGain('gun_barrel_overheat'));
		},
		earthOverheat() {
			once(earthOverheatBuffer, overheatGain('earth_gun_overheat'));
		},
		dry() {
			once(dryBuffer, overheatGain('trigger_pulled_but_not_cooled'));
		},
		emptyMissiles() {
			once(emptyBuffer, emptyMissilesGain());
		},
		suitButton() {
			once(suitBuffer, suitButtonGain());
		},
		sting(scale = 1) {
			// Synthesised: no decode; muted or silent, it is not started at all.
			if (!ctx || !master || muted || quiet() || !(scale > 0)) return;
			playSting(ctx, master, ctx.currentTime, scale);
		},
		blaster() {
			if (!ctx || !master || muted || quiet()) return;
			playBlaster(ctx, master, ctx.currentTime);
		},
		barrierHit(distance) {
			// Synthesised (#2141): no decode; muted, hushed, or out of range starts nothing.
			if (!ctx || !master || muted || quiet()) return;
			const gain = barrierHitGain(distance);
			if (gain <= 0) return;
			if (!barrierHitDue(lastBarrierAt, ctx.currentTime)) return;
			lastBarrierAt = ctx.currentTime;
			playBarrierCrackle(ctx, master, ctx.currentTime, gain);
		},
		blip() {
			// David's file, at its own level; before it is ready, or muted, nothing.
			once(blipBuffer, BLIP.gain);
		},
		hit(strength) {
			// A hit before the sound is ready is dropped: late, it would not match the flare.
			if (!ctx || !master || !buffer) return;
			const gain = shieldHitGain(strength);
			if (gain <= 0) return;
			// Rapid fire (#720): a hit on the heels of the last is dropped, not stacked.
			if (!shieldHitDue(lastAt, ctx.currentTime)) return;
			lastAt = ctx.currentTime;
			last?.gain.setTargetAtTime(0, ctx.currentTime, CUT);
			const voice = ctx.createGain();
			// Muted, the voice is silent itself: Chromium does not run an idle master's
			// glide to 0, so the first tens of ms of a hit after a quiet mute leaked (#246 review).
			voice.gain.value = muted || quiet() ? 0 : gain;
			voice.connect(master);
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.connect(voice);
			const playing = { source, voice };
			source.onended = () => {
				source.disconnect();
				voice.disconnect();
				live.delete(playing);
				if (last === voice) last = null;
			};
			source.start(ctx.currentTime);
			live.add(playing);
			last = voice;
			hits++;
		}
	};
}
