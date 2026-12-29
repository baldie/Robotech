// The blast doors' sound (#658): David's blast_doors recording, played on the
// engine's bus when the doors high on the end wall open, so the Sound mute,
// the hidden-tab suspend and the MIA hush (#637) cover it. core/audio/blastDoors
// says when, from where in the file, and how loud; this fetches and decodes
// the file, plays one voice per opening, and keeps it at the doors as the
// camera moves: louder nearer, panned to their side.
import blastOgg from '../../assets/audio/sfx/blast_doors.ogg?url';
import blastAac from '../../assets/audio/sfx/blast_doors.m4a?url';
import { alarmVoice } from '../core/audio/carAlarm';
import {
	BLAST_DOORS,
	BLAST_IDLE,
	blastGain,
	stepBlastCue,
	type BlastCue
} from '../core/audio/blastDoors';
import type { Ear } from '../core/audio/intruder';
import { length, sub, type Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** The built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const BLAST_URLS = { blast_doors: { ogg: blastOgg, aac: blastAac } } as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = BLAST_URLS;

/** Seconds of ramp at the start: the play begins mid-file, so it fades in, never a click. */
const FADE_IN_S = 0.01;
/** The time constant the level and pan follow the camera with: smooth, never zippered. */
const FOLLOW_TAU = 0.05;
/**
 * Seconds an opening waits for the file if it is not decoded yet: the doors
 * snap open under the arrival's black on the first frames the city is up,
 * often before the fetch is back. Later than this, the doors are well open
 * and it stays silent.
 */
const LATE_S = 0.5;

export interface BlastDoorAudio {
	/**
	 * Each frame the doors exist: `open` how far open they are (0 shut, 1
	 * open), `at` the doorway, `ear` the camera. Starts the sound as they
	 * begin to open, cuts it if they turn back, and keeps it at the doors.
	 */
	frame(open: number, at: Vec3, ear: Ear | null): void;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly envelope: GainNode;
	readonly level: GainNode;
	readonly pan: StereoPannerNode | null;
}

export function createBlastDoorAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ on = true }: { on?: boolean } = {}
): BlastDoorAudio {
	let cue: BlastCue = BLAST_IDLE;
	let buffer: AudioBuffer | null = null;
	let made: AudioContext | null = null;
	let voice: Voice | null = null;
	/** When an opening was cued before the file was ready (context seconds), else null. */
	let pending: number | null = null;

	function decode(ctx: AudioContext): Promise<AudioBuffer> {
		const { ogg, aac } = BLAST_URLS.blast_doors;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		return get(vorbis ? ogg : aac).catch((first: unknown) =>
			get(vorbis ? aac : ogg).catch(() => Promise.reject(first))
		);
	}

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffer = null;
		decode(ctx)
			.then((decoded) => {
				if (made === ctx) buffer = decoded;
			})
			.catch((error: unknown) => console.warn('Blast door sound unavailable:', error));
	}

	function place(v: Voice, ctx: AudioContext, at: Vec3, ear: Ear | null) {
		const d = ear ? length(sub(at, ear.eye)) : 0;
		v.level.gain.setTargetAtTime(blastGain(d), ctx.currentTime, FOLLOW_TAU);
		v.pan?.pan.setTargetAtTime(alarmVoice(at, ear).pan, ctx.currentTime, FOLLOW_TAU);
	}

	/** Starts the opening's voice, `late` seconds after the doors began: that far into the file and the hold. */
	function start(ctx: AudioContext, out: AudioNode, at: Vec3, ear: Ear | null, late = 0) {
		if (!buffer) {
			pending = ctx.currentTime;
			return;
		}
		pending = null;
		const t = ctx.currentTime;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		const envelope = ctx.createGain();
		const full = t + FADE_IN_S;
		const held = t + Math.max(FADE_IN_S, BLAST_DOORS.holdS - late);
		const ends = held + BLAST_DOORS.fadeS;
		envelope.gain.setValueAtTime(0, t);
		envelope.gain.linearRampToValueAtTime(1, full);
		envelope.gain.setValueAtTime(1, held);
		envelope.gain.linearRampToValueAtTime(0, ends);
		const level = ctx.createGain();
		const d = ear ? length(sub(at, ear.eye)) : 0;
		level.gain.value = blastGain(d);
		// Every current browser has a StereoPannerNode; without one it plays centred.
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		if (pan) pan.pan.value = alarmVoice(at, ear).pan;
		source.connect(envelope);
		envelope.connect(level);
		(pan ? level.connect(pan) : level).connect(out);
		const v: Voice = { source, envelope, level, pan };
		source.onended = () => {
			source.disconnect();
			envelope.disconnect();
			level.disconnect();
			pan?.disconnect();
			if (voice === v) voice = null;
		};
		source.start(t, BLAST_DOORS.offsetS + late);
		source.stop(ends + 0.02);
		voice = v;
	}

	function cut(ctx: AudioContext) {
		pending = null;
		if (!voice) return;
		const t = ctx.currentTime;
		voice.envelope.gain.cancelScheduledValues(t);
		voice.envelope.gain.setTargetAtTime(0, t, BLAST_DOORS.cutS / 3);
		voice.source.stop(t + BLAST_DOORS.cutS);
		voice = null;
	}

	return {
		frame(open, at, ear) {
			if (!on) return;
			const bus = engine.bus();
			if (bus) load(bus.ctx);
			const next = stepBlastCue(cue, open);
			cue = next.state;
			if (!bus) return;
			const { ctx, out } = bus;
			if (next.cue === 'cut') cut(ctx);
			if (next.cue === 'start') {
				cut(ctx);
				start(ctx, out, at, ear);
			} else if (pending !== null && buffer) {
				const late = ctx.currentTime - pending;
				pending = null;
				if (late <= LATE_S) start(ctx, out, at, ear, late);
			}
			if (voice && next.cue !== 'start') place(voice, ctx, at, ear);
		}
	};
}
