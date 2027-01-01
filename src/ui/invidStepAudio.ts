// David's non-Scout Invid footstep sound on Earth (#4382): Soldier, Shock
// Trooper and Enforcer walking and running footsteps play `invid_step.ogg`/`.m4a`
// on the engine's outside bus (`bus.outside ?? bus.out`), so indoor walls muffle
// them (#719) and Sound mute, MIA hush and hidden-tab suspend cover them.
// Scouts retain their existing Zentraedi footstep audio via `filmAudio.foes()`.
//
// core/audio/invidSteps decides loudness, pitch, pan, trim and pacing on the
// sim clock; this fetches, decodes, voice-caps and plays the clip.
import invidStepOgg from '../../assets/audio/sfx/invid_step.ogg?url';
import invidStepAac from '../../assets/audio/sfx/invid_step.m4a?url';
import { admitVoice } from '../core/audio/foes';
import { INVID_STEP_AUDIO, INVID_STEP_CLIP, type InvidStepPlay } from '../core/audio/invidSteps';
import type { EngineAudio } from './engineAudio';

/** Built URLs for `invid_step`: Vorbis OGG and its AAC twin for Safari. */
export const INVID_STEP_URLS = {
	[INVID_STEP_CLIP.name]: { ogg: invidStepOgg, aac: invidStepAac }
} as const;

/** Registered with the audio check (`ui/lazySfxFiles`, #3721). */
export const lazySfx = INVID_STEP_URLS;

export interface InvidStepAudio {
	/** Fetches and decodes `invid_step` once the bus exists, ahead of the first non-Scout step. */
	warm(): void;
	/** Whether `invid_step` has decoded on the active AudioContext. */
	readonly ready: boolean;
	/** Plays one frame's paced non-Scout footfalls onto the outside bus. */
	play(plays: readonly InvidStepPlay[]): void;
	/** Fades out every sounding step (pause, end run, victory, restart). */
	stop(): void;
	/** Counts for checks: total steps started and voices currently sounding. */
	readonly heard: { readonly played: number; readonly sounding: number };
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
	readonly pan: StereoPannerNode | null;
	readonly gain: number;
}

export function createInvidStepAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ lowPower = false }: { readonly lowPower?: boolean } = {}
): InvidStepAudio {
	const cap = INVID_STEP_AUDIO.voices[lowPower ? 'lowPower' : 'desktop'];
	const active: Voice[] = [];
	let made: AudioContext | null = null;
	let buffer: AudioBuffer | null = null;
	let played = 0;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffer = null;
		active.length = 0;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		const urls = INVID_STEP_URLS.invid_step;
		get(vorbis ? urls.ogg : urls.aac)
			.catch(() => get(vorbis ? urls.aac : urls.ogg))
			.then((decoded) => {
				if (made === ctx) buffer = decoded;
			})
			.catch((error: unknown) => console.warn('Invid footstep sound unavailable:', error));
	}

	function stopSource(source: AudioBufferSourceNode, when: number) {
		try {
			source.stop(when);
		} catch {
			// Already ended (WebKit/Safari safety).
		}
	}

	function fadeOut(ctx: AudioContext, voice: Voice, seconds: number) {
		const idx = active.indexOf(voice);
		if (idx >= 0) active.splice(idx, 1);
		const t = ctx.currentTime;
		const param = voice.env.gain;
		param.cancelScheduledValues(t);
		param.setValueAtTime(param.value, t);
		param.linearRampToValueAtTime(0, t + seconds);
		stopSource(voice.source, t + seconds + 0.01);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		get ready() {
			return buffer !== null && engine.bus()?.ctx === made;
		},
		play(plays) {
			if (!plays.length) return;
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out, outside = out } = bus;
			load(ctx);
			if (ctx.state !== 'running' || !buffer) return;

			for (const p of plays) {
				if (!(p.gain > 0)) continue;
				const slot = admitVoice(
					active.map((v) => v.gain),
					p.gain,
					cap
				);
				if (slot === null) continue;
				if (slot >= 0) fadeOut(ctx, active[slot]!, INVID_STEP_AUDIO.evictFadeS);

				const t = ctx.currentTime;
				const rate = Math.max(0.25, p.rate);
				const avail = Math.max(0, buffer.duration - p.offset);
				const clipDur = p.duration === undefined ? avail : Math.min(p.duration, avail);
				const playS = clipDur / rate;
				if (!(playS > 0)) continue;

				const fadeIn = Math.min(INVID_STEP_AUDIO.fadeInS, playS * 0.25);
				const fadeOutS = Math.min(INVID_STEP_AUDIO.fadeOutS, playS * 0.5);
				const endAt = t + playS;

				const source = ctx.createBufferSource();
				source.buffer = buffer;
				source.playbackRate.value = rate;

				const env = ctx.createGain();
				env.gain.value = 0;
				env.gain.setValueAtTime(0, t);
				env.gain.linearRampToValueAtTime(p.gain, t + fadeIn);
				env.gain.setValueAtTime(p.gain, Math.max(t + fadeIn, endAt - fadeOutS));
				env.gain.linearRampToValueAtTime(0, endAt);

				const pan =
					p.pan !== 0 && typeof ctx.createStereoPanner === 'function'
						? ctx.createStereoPanner()
						: null;
				source.connect(env);
				if (pan) {
					pan.pan.value = p.pan;
					env.connect(pan);
					pan.connect(outside);
				} else env.connect(outside);

				const voice: Voice = { source, env, pan, gain: p.gain };
				active.push(voice);
				source.onended = () => {
					source.disconnect();
					env.disconnect();
					pan?.disconnect();
					const idx = active.indexOf(voice);
					if (idx >= 0) active.splice(idx, 1);
				};
				if (p.duration === undefined) source.start(t, p.offset);
				else source.start(t, p.offset, clipDur);
				played++;
			}
		},
		stop() {
			const ctx = made;
			if (!ctx) return;
			for (const voice of [...active]) fadeOut(ctx, voice, INVID_STEP_AUDIO.evictFadeS);
		},
		get heard() {
			return { played, sounding: active.length };
		}
	};
}
