// The Flowers of Life on Earth, heard (#3459): David's own recordings for
// brushing through vines (`earth_flower_brush_1..3`) and pulling at a pod
// (`earth_flower_pull_1..2`), played on the engine's bus so the Sound mute,
// hidden-tab suspend and MIA hush cover them. core/audio/flowers chooses the
// next non-repeating take and its stereo-equivalent gain; this fetches,
// decodes, plays each brush as one voice, and crossfade-loops short pull takes
// seamlessly for as long as the hold lasts.
import brush1Ogg from '../../assets/audio/sfx/earth_flower_brush_1.ogg?url';
import brush1Aac from '../../assets/audio/sfx/earth_flower_brush_1.m4a?url';
import brush2Ogg from '../../assets/audio/sfx/earth_flower_brush_2.ogg?url';
import brush2Aac from '../../assets/audio/sfx/earth_flower_brush_2.m4a?url';
import brush3Ogg from '../../assets/audio/sfx/earth_flower_brush_3.ogg?url';
import brush3Aac from '../../assets/audio/sfx/earth_flower_brush_3.m4a?url';
import pull1Ogg from '../../assets/audio/sfx/earth_flower_pull_1.ogg?url';
import pull1Aac from '../../assets/audio/sfx/earth_flower_pull_1.m4a?url';
import pull2Ogg from '../../assets/audio/sfx/earth_flower_pull_2.ogg?url';
import pull2Aac from '../../assets/audio/sfx/earth_flower_pull_2.m4a?url';
import {
	FLOWER_AUDIO_IDLE,
	FLOWER_SOUND,
	brushSound,
	pullCue,
	pullSound,
	type FlowerAudioState,
	type FlowerClip,
	type FlowerPullClip
} from '../core/audio/flowers';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx/earth_flowers.sfx). */
export const FLOWER_URLS: Readonly<
	Record<FlowerClip, { readonly ogg: string; readonly aac: string }>
> = {
	earth_flower_brush_1: { ogg: brush1Ogg, aac: brush1Aac },
	earth_flower_brush_2: { ogg: brush2Ogg, aac: brush2Aac },
	earth_flower_brush_3: { ogg: brush3Ogg, aac: brush3Aac },
	earth_flower_pull_1: { ogg: pull1Ogg, aac: pull1Aac },
	earth_flower_pull_2: { ogg: pull2Ogg, aac: pull2Aac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = FLOWER_URLS;

export interface FlowerAudio {
	/** Fetches the clips once the bus exists, ahead of the first patch on Earth. */
	warm(): void;
	/**
	 * Plays the next brush take when the player pushes into a Flower of Life
	 * (`step.brushed`), fading out any previous brush. Returns true if David's
	 * recording started, or false before decode so the caller can fall back.
	 */
	brush(): boolean;
	/**
	 * Called every frame on Earth: `pulling` is true while a pod pull hold is
	 * actively filling (`run.cells.pull.heldMs > 0` while live). Starts a
	 * non-repeating pull take, crossfade-loops cleanly if the take ends before
	 * the hold finishes, and fades out as soon as the hold ends.
	 */
	pull(pulling: boolean): void;
	/** Fades out every active brush and pull voice (on run restart). */
	stop(): void;
	/** Whether a pull voice is currently active (for tests). */
	readonly pulling: boolean;
}

interface BrushVoice {
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
}

interface PullVoice {
	readonly clip: FlowerPullClip;
	readonly gain: number;
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
	readonly startedAt: number;
	readonly duration: number;
}

export function createFlowerAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ random = Math.random }: { readonly random?: () => number } = {}
): FlowerAudio {
	let state: FlowerAudioState = FLOWER_AUDIO_IDLE;
	const buffers = new Map<FlowerClip, AudioBuffer>();
	let made: AudioContext | null = null;
	let brushVoice: BrushVoice | null = null;
	let activePull: PullVoice | null = null;
	const pullVoices = new Set<PullVoice>();

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		brushVoice = null;
		activePull = null;
		pullVoices.clear();
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(FLOWER_URLS) as FlowerClip[]) {
			const u = FLOWER_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) =>
					console.warn(`Flower of Life sound ${clip} unavailable:`, error)
				);
		}
	}

	function fadeStop(source: AudioBufferSourceNode, env: GainNode, overS: number) {
		if (!made) return;
		const t = made.currentTime;
		const param = env.gain;
		param.cancelScheduledValues(t);
		param.setValueAtTime(param.value, t);
		param.linearRampToValueAtTime(0, t + overS);
		source.stop(t + overS + 0.01);
	}

	function stopBrush() {
		if (!brushVoice) return;
		const voice = brushVoice;
		brushVoice = null;
		fadeStop(voice.source, voice.env, FLOWER_SOUND.brushCutS);
	}

	function stopPull() {
		activePull = null;
		for (const voice of pullVoices) fadeStop(voice.source, voice.env, FLOWER_SOUND.pullFadeOutS);
		pullVoices.clear();
	}

	function startPullVoice(
		ctx: AudioContext,
		out: AudioNode,
		clip: FlowerPullClip,
		gain: number,
		buffer: AudioBuffer,
		fadeInS: number
	): PullVoice {
		const t = ctx.currentTime;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		const env = ctx.createGain();
		env.gain.value = 0;
		env.gain.setValueAtTime(0, t);
		env.gain.linearRampToValueAtTime(gain, t + fadeInS);
		source.connect(env);
		env.connect(out);
		const voice: PullVoice = {
			clip,
			gain,
			source,
			env,
			startedAt: t,
			duration: buffer.duration
		};
		pullVoices.add(voice);
		source.onended = () => {
			source.disconnect();
			env.disconnect();
			pullVoices.delete(voice);
			if (activePull === voice) activePull = null;
		};
		source.start(t);
		return voice;
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		brush() {
			const bus = engine.bus();
			if (!bus) return false;
			const { ctx } = bus;
			load(ctx);
			if (ctx.state !== 'running') return false;
			const next = brushSound(state, random);
			const buffer = buffers.get(next.play.clip);
			if (!buffer) return false;
			state = next.state;
			stopBrush();
			const out = bus.outside ?? bus.out;
			const t = ctx.currentTime;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const env = ctx.createGain();
			const { brushFadeInS, brushFadeOutS } = FLOWER_SOUND;
			env.gain.value = 0;
			env.gain.setValueAtTime(0, t);
			env.gain.linearRampToValueAtTime(next.play.gain, t + brushFadeInS);
			const end = t + buffer.duration;
			env.gain.setValueAtTime(next.play.gain, Math.max(t + brushFadeInS, end - brushFadeOutS));
			env.gain.linearRampToValueAtTime(0, end);
			source.connect(env);
			env.connect(out);
			const voice: BrushVoice = { source, env };
			brushVoice = voice;
			source.onended = () => {
				source.disconnect();
				env.disconnect();
				if (brushVoice === voice) brushVoice = null;
			};
			source.start(t);
			return true;
		},
		pull(pulling) {
			const bus = engine.bus();
			if (!bus) {
				if (!pulling) stopPull();
				return;
			}
			const { ctx } = bus;
			load(ctx);
			const cue = pullCue(!!activePull, pulling);
			if (cue === 'stop') {
				stopPull();
				return;
			}
			if (cue === 'start') {
				if (ctx.state !== 'running') return;
				const next = pullSound(state, random);
				const buffer = buffers.get(next.play.clip);
				if (!buffer) return;
				state = next.state;
				activePull = startPullVoice(
					ctx,
					bus.outside ?? bus.out,
					next.play.clip,
					next.play.gain,
					buffer,
					FLOWER_SOUND.pullFadeInS
				);
				return;
			}
			// Continue holding: crossfade cleanly before a short take runs out.
			if (!pulling || !activePull || ctx.state !== 'running') return;
			const remaining = activePull.startedAt + activePull.duration - ctx.currentTime;
			if (remaining > FLOWER_SOUND.pullCrossfadeS) return;
			const buffer = buffers.get(activePull.clip);
			if (!buffer) return;
			const outgoing = activePull;
			const fade = Math.max(0.01, Math.min(remaining, FLOWER_SOUND.pullCrossfadeS));
			fadeStop(outgoing.source, outgoing.env, fade);
			activePull = startPullVoice(
				ctx,
				bus.outside ?? bus.out,
				outgoing.clip,
				outgoing.gain,
				buffer,
				fade
			);
		},
		stop() {
			stopBrush();
			stopPull();
		},
		get pulling() {
			return !!activePull;
		}
	};
}
