// Being killed on foot on Earth (#3461): David's own recordings played on the
// killing blow's fader (`engine.bus().own`, past the MIA hush #637, never
// muffled behind walls, still covered by the Sound mute, world cover #3304 and
// hidden-tab suspend). core/audio/pilotDown picks the non-repeating take and
// its gain (solo vs under a blast); this fetches, decodes and plays whole at
// natural pitch with click-free end fades.
import down1Ogg from '../../assets/audio/sfx/earth_pilot_down_1.ogg?url';
import down1Aac from '../../assets/audio/sfx/earth_pilot_down_1.m4a?url';
import down2Ogg from '../../assets/audio/sfx/earth_pilot_down_2.ogg?url';
import down2Aac from '../../assets/audio/sfx/earth_pilot_down_2.m4a?url';
import { PILOT_DOWN_SOUND, pilotDownCue, type PilotDownClip } from '../core/audio/pilotDown';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx/earth_pilot_down.sfx). */
export const PILOT_DOWN_URLS: Readonly<
	Record<PilotDownClip, { readonly ogg: string; readonly aac: string }>
> = {
	earth_pilot_down_1: { ogg: down1Ogg, aac: down1Aac },
	earth_pilot_down_2: { ogg: down2Ogg, aac: down2Aac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = PILOT_DOWN_URLS;

export interface PilotDownAudio {
	/** Fetches the clips once the bus exists, ahead of the first death on Earth. */
	warm(): void;
	/**
	 * Plays the next non-repeating take, fading out any active play. Returns
	 * true when David's file started, or false so the caller can fall back
	 * before decode finishes or without a running audio context.
	 */
	play(blast?: boolean): boolean;
	/** Fades out any active voice on run restart, keeping take alternation intact. */
	stop(): void;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
}

export function createPilotDownAudio(engine: Pick<EngineAudio, 'bus'>): PilotDownAudio {
	const buffers = new Map<PilotDownClip, AudioBuffer>();
	let made: AudioContext | null = null;
	let live: Voice | null = null;
	let last: PilotDownClip | null = null;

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
		for (const clip of Object.keys(PILOT_DOWN_URLS) as PilotDownClip[]) {
			const u = PILOT_DOWN_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) =>
					console.warn(`Earth pilot down sound ${clip} unavailable:`, error)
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
		param.setTargetAtTime(0, t, PILOT_DOWN_SOUND.fadeOutS / 3);
		voice.source.stop(t + PILOT_DOWN_SOUND.fadeOutS * 2);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		play(blast = false) {
			fadeOut();
			const bus = engine.bus();
			if (!bus) return false;
			const { ctx } = bus;
			const dest = bus.own ?? bus.out;
			load(ctx);
			if (ctx.state !== 'running') return false;
			const cue = pilotDownCue(blast, last);
			// If the chosen take has not decoded yet, try the other before falling back to an explosion.
			const chosen = buffers.has(cue.clip)
				? cue
				: (() => {
						const other = pilotDownCue(blast, cue.clip);
						return buffers.has(other.clip) ? other : null;
					})();
			if (!chosen) return false;
			const buffer = buffers.get(chosen.clip)!;
			last = chosen.clip;
			const t = ctx.currentTime;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const env = ctx.createGain();
			const { fadeInS, fadeOutS } = PILOT_DOWN_SOUND;
			env.gain.value = 0;
			env.gain.setValueAtTime(0, t);
			env.gain.linearRampToValueAtTime(chosen.gain, t + fadeInS);
			const end = t + buffer.duration;
			env.gain.setValueAtTime(chosen.gain, Math.max(t + fadeInS, end - fadeOutS));
			env.gain.linearRampToValueAtTime(0, end);
			source.connect(env);
			env.connect(dest);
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
