// The pilot's footsteps on foot (#416): David's recordings, played on the
// engine's bus so the Sound mute and the hidden-tab suspend cover them.
// core/audio/steps decides which slice plays and how loud; this fetches and
// decodes the files, and plays each step as one short voice.
import concreteOgg from '../../assets/audio/sfx/footsteps_concrete.ogg?url';
import concreteAac from '../../assets/audio/sfx/footsteps_concrete.m4a?url';
import grassOgg from '../../assets/audio/sfx/footsteps_grass.ogg?url';
import grassAac from '../../assets/audio/sfx/footsteps_grass.m4a?url';
import glassOgg from '../../assets/audio/sfx/single_footstep_on_broken_glass.ogg?url';
import glassAac from '../../assets/audio/sfx/single_footstep_on_broken_glass.m4a?url';
import indoorOgg from '../../assets/audio/sfx/footsteps_indoor.ogg?url';
import indoorAac from '../../assets/audio/sfx/footsteps_indoor.m4a?url';
import metalOgg from '../../assets/audio/sfx/footsteps_metal.ogg?url';
import metalAac from '../../assets/audio/sfx/footsteps_metal.m4a?url';
import woodOgg from '../../assets/audio/sfx/earth_footstep_wood_loop.ogg?url';
import woodAac from '../../assets/audio/sfx/earth_footstep_wood_loop.m4a?url';
import pilotJumpOgg from '../../assets/audio/sfx/pilot_jump.ogg?url';
import pilotJumpAac from '../../assets/audio/sfx/pilot_jump.m4a?url';
import {
	jumpSound,
	STEP_CLIPS,
	STEPS_IDLE,
	stepSound,
	type StepClip,
	type StepPlay,
	type StepState,
	type StepSurface
} from '../core/audio/steps';
import { CLIMB } from '../render/climb';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const STEP_URLS: Readonly<Record<StepClip, { ogg: string; aac: string }>> = {
	footsteps_concrete: { ogg: concreteOgg, aac: concreteAac },
	footsteps_grass: { ogg: grassOgg, aac: grassAac },
	single_footstep_on_broken_glass: { ogg: glassOgg, aac: glassAac },
	footsteps_indoor: { ogg: indoorOgg, aac: indoorAac },
	footsteps_metal: { ogg: metalOgg, aac: metalAac },
	earth_footstep_wood_loop: { ogg: woodOgg, aac: woodAac },
	pilot_jump: { ogg: pilotJumpOgg, aac: pilotJumpAac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = STEP_URLS;

/** This page's own pilot. */
const HERE = { gain: 1, pan: 0 };

/** Seconds each slice fades out over at its end, so a cut never clicks. */
const TAIL_S = 0.03;

export interface StepAudio {
	/** Fetches the files once the bus exists: call while the pilot is out, before the first step. */
	warm(): void;
	/** A foot came down on `surface`; `landed` (m/s down) for a landing; `from`, another player's (#3034), as far off and to the side it is. */
	step(surface: StepSurface, landed?: number, from?: { gain: number; pan: number }): void;
	/** The pilot pushed off the ground (#757, David's pilot_jump). */
	jump(): void;
	/**
	 * What core says the pilot did this step (`RunStep.foot`), at `clock` (the sim's, ms):
	 * `jump` as they push off, and once as they take off into the Veritech (#4490),
	 * the knees' bend after the press (render/climb).
	 */
	hops(foot: FootNews | undefined, clock: number): void;
}

/** As much of the step's word on the pilot as `hops` reads. */
export interface FootNews {
	readonly exited: boolean;
	readonly boarded: boolean;
	readonly jumped?: true;
	readonly landed?: number;
}

export function createStepAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ random = Math.random }: { random?: () => number } = {}
): StepAudio {
	let state: StepState = STEPS_IDLE;
	/** The sim clock (ms) last heard, when they got in and are yet to take off, and when they jumped and are yet to land. */
	let at = 0;
	let pushed: number | null = null;
	let aloft: number | null = null;
	const buffers = new Map<StepClip, AudioBuffer>();
	let made: AudioContext | null = null;

	function decode(ctx: AudioContext, urls: { ogg: string; aac: string }): Promise<AudioBuffer> {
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
		for (const clip of Object.keys(STEP_URLS) as StepClip[])
			decode(ctx, STEP_URLS[clip])
				.then((buffer) => buffers.set(clip, buffer))
				.catch((error: unknown) => console.warn(`Footstep ${clip} unavailable:`, error));
	}

	function voice(bus: { ctx: AudioContext; out: AudioNode }, play: StepPlay, from = HERE) {
		const buffer = buffers.get(play.clip);
		if (!buffer) return;
		const { ctx, out } = bus;
		const t = ctx.currentTime;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.value = play.rate;
		const gain = ctx.createGain();
		const ring = play.duration / play.rate;
		gain.gain.setValueAtTime(play.gain * from.gain, t);
		gain.gain.setValueAtTime(play.gain * from.gain, t + Math.max(0, ring - TAIL_S));
		gain.gain.linearRampToValueAtTime(0, t + ring);
		source.connect(gain);
		const pan =
			from.pan && typeof ctx.createStereoPanner === 'function' && ctx.createStereoPanner();
		if (pan) {
			pan.pan.value = from.pan;
			gain.connect(pan);
			pan.connect(out);
		} else gain.connect(out);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
			if (pan) pan.disconnect();
		};
		source.start(t, play.offset, play.duration);
	}

	function jump() {
		const bus = engine.bus();
		if (!bus) return;
		load(bus.ctx);
		voice(bus, jumpSound(random));
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(surface, landed, from) {
			const bus = engine.bus();
			if (!bus) return;
			load(bus.ctx);
			const next = stepSound(state, surface, random, landed);
			state = next.state;
			voice(bus, next.play, from);
		},
		jump,
		hops(foot, clock) {
			// A clock gone back is another run's: none of the last one's is left.
			if (clock < at) pushed = aloft = null;
			at = clock;
			if (foot?.landed || foot?.exited) aloft = null;
			// Out again before they left the ground: no hop.
			if (foot?.exited) pushed = null;
			if (foot?.jumped) {
				aloft = clock;
				jump();
			}
			if (foot?.boarded) {
				// In from the middle of a jump, its sound is this takeoff's.
				const heard = aloft !== null && clock - aloft < STEP_CLIPS.pilot_jump.seconds * 1000;
				pushed = heard ? null : clock;
				aloft = null;
			}
			if (pushed !== null && clock - pushed >= CLIMB.pushMs) {
				pushed = null;
				jump();
			}
		}
	};
}
