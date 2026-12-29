// The Cyclone armour's back jets on Earth (#3449): David's glide loop
// (`earth_armour_jets_loop`) and jump kick (`earth_armour_jump`), played on
// the engine's bus so the Sound mute, the hidden-tab suspend and the MIA hush
// cover them. core/audio/armourJets says how loud the glide is and which jump
// take plays; this fetches and decodes the files and keeps the voices.
import jetsOgg from '../../assets/audio/sfx/earth_armour_jets_loop.ogg?url';
import jetsAac from '../../assets/audio/sfx/earth_armour_jets_loop.m4a?url';
import jumpOgg from '../../assets/audio/sfx/earth_armour_jump.ogg?url';
import jumpAac from '../../assets/audio/sfx/earth_armour_jump.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import {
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

type Clip = keyof typeof ARMOUR_JETS_URLS;
const LOOP = loops.earth_armour_jets_loop;
/** Seconds a previous jump's tail fades over if another jump starts before it ends. */
const JUMP_CUT_S = 0.04;

export interface ArmourJetsAudio {
	/** Fetches and decodes the clips ahead of the first sprint or jump. */
	warm(): void;
	/** Plays the jump kick; `pick` (the sim step count) chooses among takes without repeating. */
	jump(pick: number): void;
	/** Every frame: the glide loop's target linear gain (core/audio/armourJets), or 0 for silent. */
	frame(gain: number): void;
	/** Whether the glide loop is sounding now, for the checks. */
	readonly gliding: boolean;
}

interface GlideVoice {
	readonly source: AudioBufferSourceNode;
	/** Follows the glide's speed. */
	readonly gain: GainNode;
	/** Fades the loop in and out cleanly at start and stop. */
	readonly life: GainNode;
}

interface JumpVoice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
}

export function createArmourJetsAudio(engine: Pick<EngineAudio, 'bus'>): ArmourJetsAudio {
	let made: AudioContext | null = null;
	const buffers = new Map<Clip, AudioBuffer>();
	let glide: GlideVoice | null = null;
	let lastJumpVoice: JumpVoice | null = null;
	let lastJumpClip: ArmourJumpClip | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		glide = null;
		lastJumpVoice = null;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const [name, u] of Object.entries(ARMOUR_JETS_URLS) as [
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

	function stopGlide(ctx: AudioContext) {
		if (!glide) return;
		const { source, life } = glide;
		glide = null;
		const t = ctx.currentTime;
		life.gain.cancelScheduledValues(t);
		life.gain.setValueAtTime(life.gain.value, t);
		life.gain.linearRampToValueAtTime(0, t + ARMOUR_JETS.fadeOutS);
		source.stop(t + ARMOUR_JETS.fadeOutS + 0.01);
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
		frame(level) {
			if (!(level > 0)) {
				if (!glide) return;
				const bus = engine.bus();
				if (bus) stopGlide(bus.ctx);
				else glide = null;
				return;
			}
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			// A suspended context (a hidden tab) starts nothing; it picks up where it was.
			if (ctx.state !== 'running') return;
			const t = ctx.currentTime;
			if (glide) {
				glide.gain.gain.setTargetAtTime(level, t, ARMOUR_JETS.followS);
				return;
			}
			const buffer = buffers.get(ARMOUR_JETS_LOOP_CLIP.name);
			if (!buffer) return;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.loop = true;
			source.loopStart = LOOP.start;
			source.loopEnd = LOOP.end;
			const gain = ctx.createGain();
			gain.gain.setValueAtTime(level, t);
			const life = ctx.createGain();
			life.gain.setValueAtTime(0, t);
			life.gain.linearRampToValueAtTime(1, t + ARMOUR_JETS.fadeInS);
			source.connect(gain);
			gain.connect(life);
			life.connect(out);
			source.onended = () => {
				source.disconnect();
				gain.disconnect();
				life.disconnect();
			};
			source.start(t, LOOP.start);
			glide = { source, gain, life };
		},
		get gliding() {
			return glide !== null;
		}
	};
}
