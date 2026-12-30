/**
 * Salvaging scrap on Earth, heard (#3465): David's own recordings played on the
 * engine's main bus (`bus.out`, so Sound mute, hidden-tab suspend and MIA hush
 * cover them while indoor walls never muffle work at the pilot's hands).
 * `core/audio/scrap` decides levels, non-repeating take order and pickup stream
 * grouping; this fetches, decodes, loops seamlessly and manages active voices.
 */
import loop1Ogg from '../../assets/audio/sfx/earth_salvage_loop_1.ogg?url';
import loop1Aac from '../../assets/audio/sfx/earth_salvage_loop_1.m4a?url';
import loop2Ogg from '../../assets/audio/sfx/earth_salvage_loop_2.ogg?url';
import loop2Aac from '../../assets/audio/sfx/earth_salvage_loop_2.m4a?url';
import done2Ogg from '../../assets/audio/sfx/earth_salvage_done_2.ogg?url';
import done2Aac from '../../assets/audio/sfx/earth_salvage_done_2.m4a?url';
import done3Ogg from '../../assets/audio/sfx/earth_salvage_done_3.ogg?url';
import done3Aac from '../../assets/audio/sfx/earth_salvage_done_3.m4a?url';
import done4Ogg from '../../assets/audio/sfx/earth_salvage_done_4.ogg?url';
import done4Aac from '../../assets/audio/sfx/earth_salvage_done_4.m4a?url';
import pickupOgg from '../../assets/audio/sfx/earth_scrap_pickup.ogg?url';
import pickupAac from '../../assets/audio/sfx/earth_scrap_pickup.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import {
	nextScrapLoop,
	SALVAGE_LOOP_TAKES,
	SCRAP_AUDIO,
	SCRAP_TURNS_IDLE,
	scrapGain,
	scrapPickupDue,
	scrapStepCues,
	type ScrapClip,
	type ScrapLoopClip,
	type ScrapTurns
} from '../core/audio/scrap';
import type { RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const SCRAP_URLS: Readonly<
	Record<ScrapClip, { readonly ogg: string; readonly aac: string }>
> = {
	earth_salvage_loop_1: { ogg: loop1Ogg, aac: loop1Aac },
	earth_salvage_loop_2: { ogg: loop2Ogg, aac: loop2Aac },
	earth_salvage_done_2: { ogg: done2Ogg, aac: done2Aac },
	earth_salvage_done_3: { ogg: done3Ogg, aac: done3Aac },
	earth_salvage_done_4: { ogg: done4Ogg, aac: done4Aac },
	earth_scrap_pickup: { ogg: pickupOgg, aac: pickupAac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = SCRAP_URLS;

const LOOP_POINTS: Readonly<
	Record<ScrapLoopClip, { readonly start: number; readonly end: number }>
> = {
	earth_salvage_loop_1: loops.earth_salvage_loop_1,
	earth_salvage_loop_2: loops.earth_salvage_loop_2
};

export interface ScrapAudio {
	/** Fetches and decodes the clips once the bus exists, ahead of the first salvage on Earth. */
	warm(): void;
	/** One sim step's `scrap` events: working loop, clatter as parts free, and bag-catch pickup. */
	step(scrap: RunStep['scrap'], pick: number): void;
	/** Fades out the working loop (on pause, MIA, run end, or release). */
	stopWork(): void;
	/** Stops all active voices and resets take state (on run reset or leaving Earth). */
	stop(): void;
	/** Whether the working loop is sounding right now, for checks. */
	readonly working: boolean;
}

interface ActiveVoice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
}

export function createScrapAudio(engine: Pick<EngineAudio, 'bus'>): ScrapAudio {
	const buffers = new Map<ScrapClip, AudioBuffer>();
	let made: AudioContext | null = null;
	let turns: ScrapTurns = SCRAP_TURNS_IDLE;
	let workVoice: ActiveVoice | null = null;
	let pickupVoice: ActiveVoice | null = null;
	let lastPickupAt: number | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		workVoice = null;
		pickupVoice = null;
		lastPickupAt = null;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(SCRAP_URLS) as ScrapClip[]) {
			const u = SCRAP_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Earth salvage sound ${clip} unavailable:`, error));
		}
	}

	function fadeVoice(ctx: AudioContext, voice: ActiveVoice, fadeS: number) {
		const t = ctx.currentTime;
		const g = voice.gain.gain;
		g.cancelScheduledValues(t);
		g.setValueAtTime(g.value, t);
		g.linearRampToValueAtTime(0, t + fadeS);
		voice.source.stop(t + fadeS + 0.01);
	}

	function stopWork() {
		if (!workVoice || !made) return;
		const active = workVoice;
		workVoice = null;
		fadeVoice(made, active, SCRAP_AUDIO.workFadeOutS);
	}

	function stopAll() {
		stopWork();
		if (pickupVoice && made) {
			const active = pickupVoice;
			pickupVoice = null;
			fadeVoice(made, active, SCRAP_AUDIO.pickupCutS);
		}
		lastPickupAt = null;
		turns = SCRAP_TURNS_IDLE;
	}

	function startWork(ctx: AudioContext, out: AudioNode, pick: number) {
		const chosen = nextScrapLoop(turns, pick);
		let clip: ScrapLoopClip = chosen.cue.clip;
		let gainLevel = chosen.cue.gain;
		let nextTurns = chosen.turns;
		let buffer = buffers.get(clip);
		if (!buffer) {
			// Fall back to any other decoded loop while the preferred one is still decoding.
			const readyIndex = SALVAGE_LOOP_TAKES.findIndex((name) => buffers.has(name));
			if (readyIndex < 0) return;
			clip = SALVAGE_LOOP_TAKES[readyIndex]!;
			buffer = buffers.get(clip)!;
			gainLevel = scrapGain(clip, SCRAP_AUDIO.lufs.work);
			nextTurns = { ...turns, loopTake: readyIndex };
		}
		turns = nextTurns;
		const pts = LOOP_POINTS[clip];
		const t = ctx.currentTime;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.loopStart = pts.start;
		source.loopEnd = pts.end;
		const gain = ctx.createGain();
		gain.gain.value = 0;
		gain.gain.setValueAtTime(0, t);
		gain.gain.linearRampToValueAtTime(gainLevel, t + SCRAP_AUDIO.workFadeInS);
		source.connect(gain);
		gain.connect(out);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
		};
		source.start(t, pts.start);
		workVoice = { source, gain };
	}

	function playOneShot(
		ctx: AudioContext,
		out: AudioNode,
		buffer: AudioBuffer,
		level: number
	): ActiveVoice {
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		const gain = ctx.createGain();
		gain.gain.value = level;
		source.connect(gain);
		gain.connect(out);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
		};
		source.start(ctx.currentTime);
		return { source, gain };
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(scrap, pick) {
			const bus = engine.bus();
			if (!bus) {
				stopWork();
				return;
			}
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') {
				if (!scrap?.working) stopWork();
				return;
			}

			const now = ctx.currentTime;
			const pickupDue = scrapPickupDue(lastPickupAt, now);
			const cues = scrapStepCues(scrap, turns, pick, pickupDue);
			turns = cues.turns;

			if (cues.working) {
				if (!workVoice) startWork(ctx, out, pick);
			} else {
				stopWork();
			}

			if (cues.done) {
				const buffer = buffers.get(cues.done.clip);
				if (buffer) playOneShot(ctx, out, buffer, cues.done.gain);
			}

			if (cues.pickup) {
				const buffer = buffers.get(cues.pickup.clip);
				if (buffer) {
					if (pickupVoice) fadeVoice(ctx, pickupVoice, SCRAP_AUDIO.pickupCutS);
					const voice = playOneShot(ctx, out, buffer, cues.pickup.gain);
					pickupVoice = voice;
					const prevOnEnded = voice.source.onended;
					voice.source.onended = () => {
						prevOnEnded?.call(voice.source, new Event('ended'));
						if (pickupVoice === voice) pickupVoice = null;
					};
					lastPickupAt = now;
				}
			}
		},
		stopWork,
		stop: stopAll,
		get working() {
			return !!workVoice;
		}
	};
}
