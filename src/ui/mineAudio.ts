// Proximity mine sounds on Earth (#3458): David's `earth_mine_plant` and
// `earth_mine_arm`, and his city's `boombox_disc_insert` for picking one up,
// played on the engine's unmuffled bus (so planting or arming
// inside a house doorway is never muffled, while Sound mute, hidden-tab suspend
// and MIA hush all cover them). core/audio/mines decides which clips, gains and
// stereo pan play from the step; this fetches, decodes, plays with click-free
// end fades and stops cleanly on run reset.
import plantOgg from '../../assets/audio/sfx/earth_mine_plant.ogg?url';
import plantAac from '../../assets/audio/sfx/earth_mine_plant.m4a?url';
import armOgg from '../../assets/audio/sfx/earth_mine_arm.ogg?url';
import armAac from '../../assets/audio/sfx/earth_mine_arm.m4a?url';
import discOgg from '../../assets/audio/sfx/boombox_disc_insert.ogg?url';
import discAac from '../../assets/audio/sfx/boombox_disc_insert.m4a?url';
import type { Ear } from '../core/audio/intruder';
import { MINE_SOUND, mineStepCues, type MineClip, type MinePlayClip } from '../core/audio/mines';
import type { RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const MINE_URLS: Readonly<Record<MineClip, { readonly ogg: string; readonly aac: string }>> =
	{
		earth_mine_plant: { ogg: plantOgg, aac: plantAac },
		earth_mine_arm: { ogg: armOgg, aac: armAac }
	};

/** Everything fetched here: the mines' own, and the disc, which ui/filmAudio registers. */
export const MINE_PLAY_URLS: Readonly<
	Record<MinePlayClip, { readonly ogg: string; readonly aac: string }>
> = { ...MINE_URLS, boombox_disc_insert: { ogg: discOgg, aac: discAac } };

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = MINE_URLS;

export interface MineAudio {
	/** Fetches the clips once the bus exists, ahead of the first mine picked up on Earth. */
	warm(): void;
	/** One step's events: a mine taken, one planted, and any arming clicks in earshot. */
	step(step: Pick<RunStep, 'mines' | 'hand'>, ear: Ear | null): void;
	/** Fades out any active mine sounds (e.g. on run restart). */
	stop(): void;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
	readonly pan: StereoPannerNode | null;
}

export function createMineAudio(engine: Pick<EngineAudio, 'bus'>): MineAudio {
	const buffers = new Map<MinePlayClip, AudioBuffer>();
	const voices = new Set<Voice>();
	let made: AudioContext | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		voices.clear();
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(MINE_PLAY_URLS) as MinePlayClip[]) {
			const u = MINE_PLAY_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Earth mine sound ${clip} unavailable:`, error));
		}
	}

	function stopAll() {
		if (!made || !voices.size) return;
		const t = made.currentTime;
		for (const voice of voices) {
			const param = voice.env.gain;
			param.cancelScheduledValues(t);
			param.setValueAtTime(param.value, t);
			param.setTargetAtTime(0, t, MINE_SOUND.fadeOutS / 3);
			voice.source.stop(t + MINE_SOUND.fadeOutS * 2);
		}
		voices.clear();
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(step, ear) {
			const cues = mineStepCues(step, ear);
			if (!cues.length) return;
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const t = ctx.currentTime;
			const { fadeInS, fadeOutS } = MINE_SOUND;
			for (const cue of cues) {
				const buffer = buffers.get(cue.clip);
				if (!buffer) continue;
				const source = ctx.createBufferSource();
				source.buffer = buffer;
				const rate = cue.rate ?? 1;
				if (rate !== 1) source.playbackRate.value = rate;
				const env = ctx.createGain();
				env.gain.value = 0;
				env.gain.setValueAtTime(0, t);
				env.gain.linearRampToValueAtTime(cue.gain, t + fadeInS);
				const end = t + (cue.take ?? buffer.duration) / rate;
				env.gain.setValueAtTime(cue.gain, Math.max(t + fadeInS, end - fadeOutS));
				env.gain.linearRampToValueAtTime(0, end);
				const pan =
					cue.pan !== 0 && typeof ctx.createStereoPanner === 'function'
						? ctx.createStereoPanner()
						: null;
				source.connect(env);
				if (pan) {
					pan.pan.value = cue.pan;
					env.connect(pan);
					pan.connect(out);
				} else env.connect(out);
				const voice: Voice = { source, env, pan };
				voices.add(voice);
				source.onended = () => {
					source.disconnect();
					env.disconnect();
					pan?.disconnect();
					voices.delete(voice);
				};
				if (cue.take === undefined) source.start(t);
				else source.start(t, 0, cue.take);
			}
		},
		stop: stopAll
	};
}
