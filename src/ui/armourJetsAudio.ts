// The Cyclone armour's back jets on Earth (#3449): David's glide loop
// (`earth_armour_jets_loop`), jump kick (`earth_armour_jump`) and, while the
// jump's thrusters push, his Veritech's `afterburner_loop`, played on the
// engine's bus so the Sound mute, the hidden-tab suspend and the MIA hush
// cover them. core/audio/armourJets says how loud each loop is and which jump
// take plays; this fetches and decodes the files and keeps the voices.
import jetsOgg from '../../assets/audio/sfx/earth_armour_jets_loop.ogg?url';
import jetsAac from '../../assets/audio/sfx/earth_armour_jets_loop.m4a?url';
import jumpOgg from '../../assets/audio/sfx/earth_armour_jump.ogg?url';
import jumpAac from '../../assets/audio/sfx/earth_armour_jump.m4a?url';
import burnOgg from '../../assets/audio/sfx/afterburner_loop.ogg?url';
import burnAac from '../../assets/audio/sfx/afterburner_loop.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import {
	ARMOUR_BURN_CLIP,
	ARMOUR_JETS,
	ARMOUR_JETS_LOOP_CLIP,
	armourJumpCue,
	type ArmourJumpClip
} from '../core/audio/armourJets';
import type { EngineAudio } from './engineAudio';

/** The built URLs: each OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const ARMOUR_JETS_URLS = {
	earth_armour_jets_loop: { ogg: jetsOgg, aac: jetsAac },
	earth_armour_jump: { ogg: jumpOgg, aac: jumpAac }
} as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = ARMOUR_JETS_URLS;

/**
 * All it plays. The burn's file is the engine's, which already gives it to the
 * audio check, so it is not in `lazySfx`.
 */
const URLS = { ...ARMOUR_JETS_URLS, afterburner_loop: { ogg: burnOgg, aac: burnAac } } as const;

type Clip = keyof typeof URLS;
/** Seconds a previous jump's tail fades over if another jump starts before it ends. */
const JUMP_CUT_S = 0.04;

export interface ArmourJetsAudio {
	/** Fetches and decodes the clips ahead of the first sprint or jump. */
	warm(): void;
	/** Plays the jump kick; `pick` (the sim step count) chooses among takes without repeating. */
	jump(pick: number): void;
	/** Every frame: the glide's and the burn's target linear gains (core/audio/armourJets), 0 for silent. */
	frame(glide: number, burn: number): void;
	/** Whether the glide loop is sounding now, for the checks. */
	readonly gliding: boolean;
	/** Whether the jump's burn is sounding now, for the checks. */
	readonly burning: boolean;
}

interface LoopVoice {
	readonly source: AudioBufferSourceNode;
	/** Follows the level asked for. */
	readonly gain: GainNode;
	/** Fades the loop in and out cleanly at start and stop. */
	readonly life: GainNode;
}

/** One of the loops: its file, its fades, and its voice while it sounds. */
interface Loop {
	readonly clip: keyof typeof loops & Clip;
	readonly inS: number;
	readonly outS: number;
	voice: LoopVoice | null;
}

interface JumpVoice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
}

export function createArmourJetsAudio(engine: Pick<EngineAudio, 'bus'>): ArmourJetsAudio {
	let made: AudioContext | null = null;
	const buffers = new Map<Clip, AudioBuffer>();
	const glide: Loop = {
		clip: ARMOUR_JETS_LOOP_CLIP.name,
		inS: ARMOUR_JETS.fadeInS,
		outS: ARMOUR_JETS.fadeOutS,
		voice: null
	};
	const burn: Loop = {
		clip: ARMOUR_BURN_CLIP.name,
		inS: ARMOUR_JETS.burnInS,
		outS: ARMOUR_JETS.burnOutS,
		voice: null
	};
	let lastJumpVoice: JumpVoice | null = null;
	let lastJumpClip: ArmourJumpClip | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		glide.voice = burn.voice = null;
		lastJumpVoice = null;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const [name, u] of Object.entries(URLS) as [
			Clip,
			{ readonly ogg: string; readonly aac: string }
		][])
			get(vorbis ? u.ogg : u.aac)
				.catch((first: unknown) => get(vorbis ? u.aac : u.ogg).catch(() => Promise.reject(first)))
				.then((buffer) => {
					if (made === ctx) buffers.set(name, buffer);
				})
				.catch((error: unknown) => console.warn(`Armour jets sound ${name} unavailable:`, error));
	}

	function stop(loop: Loop, ctx: AudioContext) {
		if (!loop.voice) return;
		const { source, life } = loop.voice;
		loop.voice = null;
		const t = ctx.currentTime;
		life.gain.cancelScheduledValues(t);
		life.gain.setValueAtTime(life.gain.value, t);
		life.gain.linearRampToValueAtTime(0, t + loop.outS);
		source.stop(t + loop.outS + 0.01);
	}

	function follow(loop: Loop, level: number) {
		if (!(level > 0)) {
			if (!loop.voice) return;
			const bus = engine.bus();
			if (bus) stop(loop, bus.ctx);
			else loop.voice = null;
			return;
		}
		const bus = engine.bus();
		if (!bus) return;
		const { ctx, out } = bus;
		load(ctx);
		// A suspended context (a hidden tab) starts nothing; it picks up where it was.
		if (ctx.state !== 'running') return;
		const t = ctx.currentTime;
		if (loop.voice) {
			loop.voice.gain.gain.setTargetAtTime(level, t, ARMOUR_JETS.followS);
			return;
		}
		const buffer = buffers.get(loop.clip);
		if (!buffer) return;
		const { start, end } = loops[loop.clip];
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.loopStart = start;
		source.loopEnd = end;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(level, t);
		const life = ctx.createGain();
		life.gain.setValueAtTime(0, t);
		life.gain.linearRampToValueAtTime(1, t + loop.inS);
		source.connect(gain);
		gain.connect(life);
		life.connect(out);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
			life.disconnect();
		};
		source.start(t, start);
		loop.voice = { source, gain, life };
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		jump(pick) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const { clip, gain: level } = armourJumpCue(lastJumpClip, pick);
			const buffer = buffers.get(clip);
			if (!buffer) return;
			lastJumpClip = clip;
			const t = ctx.currentTime;
			if (lastJumpVoice) {
				const prev = lastJumpVoice;
				prev.gain.gain.cancelScheduledValues(t);
				prev.gain.gain.setValueAtTime(prev.gain.gain.value, t);
				prev.gain.gain.linearRampToValueAtTime(0, t + JUMP_CUT_S);
				prev.source.stop(t + JUMP_CUT_S + 0.01);
				lastJumpVoice = null;
			}
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const gain = ctx.createGain();
			gain.gain.setValueAtTime(level, t);
			source.connect(gain);
			gain.connect(out);
			const voice: JumpVoice = { source, gain };
			lastJumpVoice = voice;
			source.onended = () => {
				source.disconnect();
				gain.disconnect();
				if (lastJumpVoice === voice) lastJumpVoice = null;
			};
			source.start(t);
		},
		frame(glideLevel, burnLevel) {
			follow(glide, glideLevel);
			follow(burn, burnLevel);
		},
		get gliding() {
			return glide.voice !== null;
		},
		get burning() {
			return burn.voice !== null;
		}
	};
}
