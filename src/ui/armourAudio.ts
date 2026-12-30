// The Cyclone armour's own sounds on Earth (#3448): steps, landings, taking a
// blow, and skidding on road vs grass/sand (#3372). Reuses David's existing
// city recordings on the engine's master bus (`bus.out`), so Sound mute, MIA
// hush, world cover and hidden-tab suspend cover every one while keeping the
// player's own suit crisp indoors.
//
// core/audio/armour decides which takes, slices, rates and levels play; this
// fetches and decodes the files, builds deterministic seeded noise buffers for
// sparks and dirt spray, and manages active skid and blow voices. Render only
// reacts to core's events.
import footstepsMetalOgg from '../../assets/audio/sfx/footsteps_metal.ogg?url';
import footstepsMetalAac from '../../assets/audio/sfx/footsteps_metal.m4a?url';
import footstepsGrassOgg from '../../assets/audio/sfx/footsteps_grass.ogg?url';
import footstepsGrassAac from '../../assets/audio/sfx/footsteps_grass.m4a?url';
import mechGunOgg from '../../assets/audio/sfx/mech_gun_movement.ogg?url';
import mechGunAac from '../../assets/audio/sfx/mech_gun_movement.m4a?url';
import carDamage1Ogg from '../../assets/audio/sfx/car_damage_1.ogg?url';
import carDamage1Aac from '../../assets/audio/sfx/car_damage_1.m4a?url';
import carDamage2Ogg from '../../assets/audio/sfx/car_damage_2.ogg?url';
import carDamage2Aac from '../../assets/audio/sfx/car_damage_2.m4a?url';
import smallGenericOgg from '../../assets/audio/sfx/small_generic_damage.ogg?url';
import smallGenericAac from '../../assets/audio/sfx/small_generic_damage.m4a?url';
import carScrape1Ogg from '../../assets/audio/sfx/car_scrape_1.ogg?url';
import carScrape1Aac from '../../assets/audio/sfx/car_scrape_1.m4a?url';
import carScrape2Ogg from '../../assets/audio/sfx/car_scrape_2.ogg?url';
import carScrape2Aac from '../../assets/audio/sfx/car_scrape_2.m4a?url';
import { seeded } from '../core/breach/random';
import {
	ARMOUR_AUDIO_IDLE,
	ARMOUR_SOUND,
	armourBlowDue,
	armourBlowPlay,
	armourLandPlay,
	armourSkidPlay,
	armourStepPlay,
	type ArmourAudioState,
	type ArmourClip,
	type ArmourClipPlay,
	type ArmourGround,
	type ArmourNoisePlay,
	type ArmourSkidSurface
} from '../core/audio/armour';
import type { EngineAudio } from './engineAudio';

/**
 * Each reused city clip's built URLs: the OGG and its AAC twin for Safari. No
 * `lazySfx` export: stepAudio, cityAudio, driveAudio and filmAudio already
 * register these files with the audio check (#3721).
 */
export const ARMOUR_URLS: Readonly<
	Record<ArmourClip, { readonly ogg: string; readonly aac: string }>
> = {
	footsteps_metal: { ogg: footstepsMetalOgg, aac: footstepsMetalAac },
	footsteps_grass: { ogg: footstepsGrassOgg, aac: footstepsGrassAac },
	mech_gun_movement: { ogg: mechGunOgg, aac: mechGunAac },
	car_damage_1: { ogg: carDamage1Ogg, aac: carDamage1Aac },
	car_damage_2: { ogg: carDamage2Ogg, aac: carDamage2Aac },
	small_generic_damage: { ogg: smallGenericOgg, aac: smallGenericAac },
	car_scrape_1: { ogg: carScrape1Ogg, aac: carScrape1Aac },
	car_scrape_2: { ogg: carScrape2Ogg, aac: carScrape2Aac }
};

/** Seconds a slice fades out over at its end so a cut never clicks. */
const TAIL_S = 0.025;
/** Seconds a sounding blow fades over when cut by a newer blow. */
const BLOW_CUT_S = 0.04;

export interface ArmourAudio {
	/** Fetches the clips ahead of the first armour event. */
	warm(): void;
	/** One footfall in Cyclone armour on `ground` ('hard' or 'soft'). */
	step(ground: ArmourGround): void;
	/** Landing from a jump/fall at `landed` m/s onto `ground`. */
	land(landed: number, ground: ArmourGround): void;
	/** A claw or shot struck the armour. */
	blow(): void;
	/**
	 * Every step while skidding into armour (#3372): active `{ surface, speed }`,
	 * or `null` when not skidding on the ground (fades out any active skid voice).
	 */
	skid(active: { readonly surface: ArmourSkidSurface; readonly speed: number } | null): void;
	/** Cuts active skid and blow voices on restart. */
	stop(): void;
}

interface ActiveVoice {
	readonly ctx: AudioContext;
	readonly master: GainNode;
	readonly sources: readonly AudioScheduledSourceNode[];
	readonly nodes: readonly AudioNode[];
}

export function createArmourAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ random = Math.random }: { random?: () => number } = {}
): ArmourAudio {
	let state: ArmourAudioState = ARMOUR_AUDIO_IDLE;
	let made: AudioContext | null = null;
	const buffers = new Map<ArmourClip, AudioBuffer>();
	const noiseBuffers = new Map<string, AudioBuffer>();
	let lastBlowAt: number | null = null;
	let activeBlow: ActiveVoice | null = null;
	let activeSkid: { readonly surface: ArmourSkidSurface; readonly voice: ActiveVoice } | null =
		null;
	/** Skid takes still sounding: a new one starts over the last one's tail, and both stop together. */
	const skidVoices = new Set<ActiveVoice>();
	let skidNextAt = 0;

	function decode(
		ctx: AudioContext,
		urls: { readonly ogg: string; readonly aac: string }
	): Promise<AudioBuffer> {
		const ogg = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		return get(ogg ? urls.ogg : urls.aac).catch((first: unknown) =>
			get(ogg ? urls.aac : urls.ogg).catch(() => Promise.reject(first))
		);
	}

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		noiseBuffers.clear();
		lastBlowAt = null;
		activeBlow = null;
		activeSkid = null;
		skidVoices.clear();
		skidNextAt = 0;
		for (const clip of Object.keys(ARMOUR_URLS) as ArmourClip[])
			decode(ctx, ARMOUR_URLS[clip])
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Armour sound ${clip} unavailable:`, error));
	}

	/** Deterministic noise buffer for sparks (sparse crackles) or dirt spray (granular bursts). */
	function noiseFor(ctx: AudioContext, spec: ArmourNoisePlay): AudioBuffer {
		const key = `${spec.seed}:${spec.sparse ? 's' : 'd'}:${Math.round(spec.durationS * 1000)}`;
		const cached = noiseBuffers.get(key);
		if (cached) return cached;
		const rate = ctx.sampleRate || 48000;
		const length = Math.max(1, Math.round(spec.durationS * rate));
		const buffer = ctx.createBuffer(1, length, rate);
		const data = buffer.getChannelData(0);
		const rnd = seeded(spec.seed);
		if (spec.sparse) {
			// Crisp metallic spark crackles: brief impulse clusters across the scrape.
			for (let i = 0; i < length; i++) data[i] = (rnd() * 2 - 1) * 0.08;
			const bursts = Math.max(8, Math.round(spec.durationS * 26));
			for (let b = 0; b < bursts; b++) {
				const at = Math.floor(rnd() * length);
				const span = Math.max(1, Math.round((0.004 + rnd() * 0.01) * rate));
				const amp = 0.45 + 0.55 * rnd();
				for (let j = 0; j < span && at + j < length; j++) {
					const env = Math.sin((Math.PI * j) / span);
					data[at + j] = Math.max(-1, Math.min(1, data[at + j]! + (rnd() * 2 - 1) * amp * env));
				}
			}
		} else {
			// Dense granular dirt/sand spray with pebble bursts and natural grit modulation.
			const env = new Float32Array(length).fill(0.45);
			const grains = Math.max(16, Math.round(spec.durationS * 48));
			for (let g = 0; g < grains; g++) {
				const at = Math.floor(rnd() * length);
				const span = Math.max(1, Math.round((0.015 + rnd() * 0.04) * rate));
				const amp = 0.25 + 0.55 * rnd();
				for (let j = 0; j < span && at + j < length; j++) {
					env[at + j] = Math.min(1, env[at + j]! + amp * Math.sin((Math.PI * j) / span) ** 2);
				}
			}
			for (let i = 0; i < length; i++) data[i] = (rnd() * 2 - 1) * env[i]!;
		}
		noiseBuffers.set(key, buffer);
		return buffer;
	}

	function fadeOut(v: ActiveVoice, seconds: number) {
		const t = v.ctx.currentTime;
		const g = v.master.gain;
		g.cancelScheduledValues(t);
		g.setValueAtTime(g.value, t);
		g.linearRampToValueAtTime(0, t + seconds);
		for (const s of v.sources) {
			try {
				s.stop(t + seconds + 0.01);
			} catch {
				// Source already ended.
			}
		}
	}

	/** Plays one clip slice into `dest`, returning its source and created nodes for cleanup. */
	function wireClip(
		ctx: AudioContext,
		dest: AudioNode,
		play: ArmourClipPlay,
		baseTime: number
	): { source: AudioBufferSourceNode; nodes: AudioNode[] } | null {
		const buffer = buffers.get(play.clip);
		if (!buffer) return null;
		const maxDur = Number.isFinite(buffer.duration)
			? Math.max(0, buffer.duration - play.offset)
			: play.duration;
		const duration = Math.min(play.duration, maxDur);
		if (!(duration > 0)) return null;
		const t = baseTime + (play.delayS ?? 0);
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.value = play.rate;

		const gain = ctx.createGain();
		const heardS = duration / play.rate;
		const holdS = Math.min(heardS, play.holdS ?? Math.max(0, heardS - TAIL_S));
		const fadeS = Math.min(Math.max(0, heardS - holdS) || TAIL_S, play.fadeS ?? TAIL_S);
		gain.gain.setValueAtTime(play.gain, t);
		gain.gain.setValueAtTime(play.gain, t + holdS);
		gain.gain.linearRampToValueAtTime(0, t + holdS + fadeS);

		const nodes: AudioNode[] = [gain];
		let head: AudioNode = source;
		if (
			(play.lowpassHz !== undefined || play.highpassHz !== undefined) &&
			typeof ctx.createBiquadFilter === 'function'
		) {
			if (play.highpassHz !== undefined) {
				const hp = ctx.createBiquadFilter();
				hp.type = 'highpass';
				hp.frequency.value = play.highpassHz;
				hp.Q.value = Math.SQRT1_2;
				head.connect(hp);
				head = hp;
				nodes.push(hp);
			}
			if (play.lowpassHz !== undefined) {
				const lp = ctx.createBiquadFilter();
				lp.type = 'lowpass';
				lp.frequency.value = play.lowpassHz;
				lp.Q.value = Math.SQRT1_2;
				head.connect(lp);
				head = lp;
				nodes.push(lp);
			}
		}
		head.connect(gain);
		gain.connect(dest);
		source.start(t, play.offset, duration);
		return { source, nodes };
	}

	/** Fires a self-cleaning one-shot clip directly onto `out`. */
	function fireClip(ctx: AudioContext, out: AudioNode, play: ArmourClipPlay, baseTime: number) {
		const wired = wireClip(ctx, out, play, baseTime);
		if (!wired) return;
		wired.source.onended = () => {
			wired.source.disconnect();
			for (const n of wired.nodes) n.disconnect();
		};
	}

	/** Wires a noise burst into `dest` over `[t, t + spec.durationS]`. */
	function wireNoise(
		ctx: AudioContext,
		dest: AudioNode,
		spec: ArmourNoisePlay,
		t: number
	): { source: AudioBufferSourceNode; nodes: AudioNode[] } | null {
		if (typeof ctx.createBuffer !== 'function') return null;
		const source = ctx.createBufferSource();
		source.buffer = noiseFor(ctx, spec);
		const env = ctx.createGain();
		const attackS = spec.sparse ? 0.015 : 0.04;
		const fadeOutS = 0.12;
		env.gain.setValueAtTime(0, t);
		env.gain.linearRampToValueAtTime(1, t + attackS);
		env.gain.setValueAtTime(1, t + Math.max(attackS, spec.durationS - fadeOutS));
		env.gain.linearRampToValueAtTime(0, t + spec.durationS);
		env.connect(dest);

		const nodes: AudioNode[] = [env];
		if (typeof ctx.createBiquadFilter === 'function') {
			for (const band of spec.bands) {
				const filter = ctx.createBiquadFilter();
				filter.type = 'bandpass';
				filter.frequency.setValueAtTime(band.hz, t);
				if (band.toHz !== undefined)
					filter.frequency.linearRampToValueAtTime(band.toHz, t + spec.durationS);
				filter.Q.value = band.q;
				const g = ctx.createGain();
				g.gain.value = band.gain;
				source.connect(filter);
				filter.connect(g);
				g.connect(env);
				nodes.push(filter, g);
			}
		} else {
			const g = ctx.createGain();
			g.gain.value = spec.bands.reduce((sum, b) => sum + b.gain, 0);
			source.connect(g);
			g.connect(env);
			nodes.push(g);
		}
		source.start(t, 0, spec.durationS);
		return { source, nodes };
	}

	function stopSkid(fadeS: number) {
		for (const voice of skidVoices) fadeOut(voice, fadeS);
		skidVoices.clear();
		activeSkid = null;
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(ground) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const next = armourStepPlay(state, ground, random);
			state = next.state;
			const t = ctx.currentTime;
			fireClip(ctx, out, next.play.boot, t);
			if (next.play.grass) fireClip(ctx, out, next.play.grass, t);
			fireClip(ctx, out, next.play.servo, t);
		},
		land(landed, ground) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const next = armourLandPlay(state, landed, ground, random);
			state = next.state;
			const t = ctx.currentTime;
			for (const b of next.play.boots) fireClip(ctx, out, b, t);
			if (next.play.grass) fireClip(ctx, out, next.play.grass, t);
			fireClip(ctx, out, next.play.knee, t);
			// Knee-absorb body thump: brief downward pitch drop.
			if (typeof ctx.createOscillator === 'function') {
				const { fromHz, toHz, durationS, gain: peak } = next.play.thump;
				const osc = ctx.createOscillator();
				osc.type = 'triangle';
				osc.frequency.setValueAtTime(fromHz, t);
				osc.frequency.exponentialRampToValueAtTime(toHz, t + durationS);
				const g = ctx.createGain();
				g.gain.setValueAtTime(0, t);
				g.gain.linearRampToValueAtTime(peak, t + 0.008);
				g.gain.exponentialRampToValueAtTime(0.0005, t + durationS);
				osc.connect(g);
				g.connect(out);
				osc.onended = () => {
					osc.disconnect();
					g.disconnect();
				};
				osc.start(t);
				osc.stop(t + durationS + 0.01);
			}
		},
		blow() {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const t = ctx.currentTime;
			if (!armourBlowDue(lastBlowAt, t)) return;
			lastBlowAt = t;
			if (activeBlow) {
				fadeOut(activeBlow, BLOW_CUT_S);
				activeBlow = null;
			}
			const next = armourBlowPlay(state, random);
			state = next.state;

			const master = ctx.createGain();
			master.gain.setValueAtTime(1, t);
			master.connect(out);
			const sources: AudioScheduledSourceNode[] = [];
			const nodes: AudioNode[] = [master];

			const wired = wireClip(ctx, master, next.play.impact, t);
			if (wired) {
				sources.push(wired.source);
				nodes.push(...wired.nodes);
			}

			if (typeof ctx.createOscillator === 'function') {
				const { hz, durationS, gain: peak } = next.play.ring;
				const ringGain = ctx.createGain();
				ringGain.gain.setValueAtTime(0, t);
				ringGain.gain.linearRampToValueAtTime(peak, t + 0.006);
				ringGain.gain.exponentialRampToValueAtTime(0.0005, t + durationS);
				ringGain.connect(master);
				nodes.push(ringGain);
				for (const f of hz) {
					const osc = ctx.createOscillator();
					osc.type = 'sine';
					osc.frequency.value = f;
					osc.connect(ringGain);
					osc.start(t);
					osc.stop(t + durationS + 0.01);
					sources.push(osc);
				}
			}

			if (!sources.length) {
				master.disconnect();
				return;
			}
			const voice: ActiveVoice = { ctx, master, sources, nodes };
			activeBlow = voice;
			let left = sources.length;
			for (const s of sources)
				s.onended = () => {
					if (--left > 0) return;
					for (const src of sources) src.disconnect();
					for (const n of nodes) n.disconnect();
					if (activeBlow === voice) activeBlow = null;
				};
		},
		skid(active) {
			if (!active) {
				stopSkid(ARMOUR_SOUND.skid.stopFadeS);
				skidNextAt = 0;
				return;
			}
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const t = ctx.currentTime;
			const switched = activeSkid !== null && activeSkid.surface !== active.surface;
			if (switched) {
				stopSkid(ARMOUR_SOUND.skid.switchFadeS);
				skidNextAt = 0;
			}
			if (t < skidNextAt) return;

			const next = armourSkidPlay(state, active.surface, active.speed, random);
			state = next.state;
			skidNextAt = t + next.play.gapS;

			const master = ctx.createGain();
			master.gain.setValueAtTime(1, t);
			master.connect(out);
			const sources: AudioScheduledSourceNode[] = [];
			const nodes: AudioNode[] = [master];

			const wired = wireClip(ctx, master, next.play.clip, t);
			if (wired) {
				sources.push(wired.source);
				nodes.push(...wired.nodes);
			}
			const noisy = wireNoise(ctx, master, next.play.noise, t);
			if (noisy) {
				sources.push(noisy.source);
				nodes.push(...noisy.nodes);
			}

			if (!sources.length) {
				master.disconnect();
				return;
			}
			const voice: ActiveVoice = { ctx, master, sources, nodes };
			activeSkid = { surface: active.surface, voice };
			skidVoices.add(voice);
			let left = sources.length;
			for (const s of sources)
				s.onended = () => {
					if (--left > 0) return;
					for (const src of sources) src.disconnect();
					for (const n of nodes) n.disconnect();
					skidVoices.delete(voice);
					if (activeSkid?.voice === voice) activeSkid = null;
				};
		},
		stop() {
			stopSkid(ARMOUR_SOUND.skid.stopFadeS);
			skidNextAt = 0;
			if (activeBlow) {
				fadeOut(activeBlow, BLOW_CUT_S);
				activeBlow = null;
			}
		}
	};
}
