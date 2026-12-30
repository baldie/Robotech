// The Cyclone changing into armour and back on Earth (#3447): David's own
// recordings played on the engine's bus (never muffled behind walls; covered by
// the Sound mute, hidden-tab suspend and MIA hush). core/audio/armourChange
// decides which clip and gain play each way; this fetches, decodes, plays whole
// at natural pitch with click-free end fades, and cuts cleanly if reversed.
import onOgg from '../../assets/audio/sfx/earth_armour_on.ogg?url';
import onAac from '../../assets/audio/sfx/earth_armour_on.m4a?url';
import offOgg from '../../assets/audio/sfx/earth_armour_off.ogg?url';
import offAac from '../../assets/audio/sfx/earth_armour_off.m4a?url';
import {
	ARMOUR_CHANGE_SOUND,
	armourChangeCue,
	type ArmourChangeClip,
	type ArmourChangeWay
} from '../core/audio/armourChange';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const ARMOUR_CHANGE_URLS: Readonly<
	Record<ArmourChangeClip, { readonly ogg: string; readonly aac: string }>
> = {
	earth_armour_on: { ogg: onOgg, aac: onAac },
	earth_armour_off: { ogg: offOgg, aac: offAac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = ARMOUR_CHANGE_URLS;

export interface ArmourChangeAudio {
	/** Fetches the clips once the bus exists, ahead of the first change on Earth. */
	warm(): void;
	/**
	 * Plays the clip for `way`, fading out any previous play. Returns true when
	 * David's file started, or false so the caller can fall back (before decode
	 * finishes, or while the context is suspended).
	 */
	play(way: ArmourChangeWay): boolean;
	/** Fades out any active play (a reversal into a fallback sound, or a run restart). */
	stop(): void;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
}

export function createArmourChangeAudio(engine: Pick<EngineAudio, 'bus'>): ArmourChangeAudio {
	const buffers = new Map<ArmourChangeClip, AudioBuffer>();
	let made: AudioContext | null = null;
	let live: Voice | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		live = null;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(ARMOUR_CHANGE_URLS) as ArmourChangeClip[]) {
			const u = ARMOUR_CHANGE_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) =>
					console.warn(`Cyclone armour change sound ${clip} unavailable:`, error)
				);
		}
	}

	function fadeOut() {
		if (!live || !made) return;
		const voice = live;
		live = null;
		const t = made.currentTime;
		const param = voice.env.gain;
		param.cancelScheduledValues(t);
		param.setValueAtTime(param.value, t);
		param.setTargetAtTime(0, t, ARMOUR_CHANGE_SOUND.fadeOutS / 3);
		voice.source.stop(t + ARMOUR_CHANGE_SOUND.fadeOutS * 2);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		play(way) {
			fadeOut();
			const cue = armourChangeCue(way);
			const bus = engine.bus();
			if (!bus) return false;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return false;
			const buffer = buffers.get(cue.clip);
			if (!buffer) return false;
			const t = ctx.currentTime;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const env = ctx.createGain();
			const { fadeInS, fadeOutS } = ARMOUR_CHANGE_SOUND;
			env.gain.value = 0;
			env.gain.setValueAtTime(0, t);
			env.gain.linearRampToValueAtTime(cue.gain, t + fadeInS);
			const end = t + buffer.duration;
			env.gain.setValueAtTime(cue.gain, Math.max(t + fadeInS, end - fadeOutS));
			env.gain.linearRampToValueAtTime(0, end);
			source.connect(env);
			env.connect(out);
			const voice: Voice = { source, env };
			live = voice;
			source.onended = () => {
				source.disconnect();
				env.disconnect();
				if (live === voice) live = null;
			};
			source.start(t);
			return true;
		},
		stop: fadeOut
	};
}
