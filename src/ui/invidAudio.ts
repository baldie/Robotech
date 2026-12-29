// The Scouts' voice (#3433, Experimental): core/audio/invidVoices makes the
// sounds, core/audio/invid says which are heard; this makes them into buffers, a
// few ms of work at a time, and plays them on the engine's bus, behind the walls
// with the pilot indoors (#719), so the Sound mute, the MIA hush and the
// hidden-tab suspend cover them. No file is fetched. Loaded only where a voice
// is picked.
import { admitVoice } from '../core/audio/foes';
import type { Ear } from '../core/audio/intruder';
import {
	hearInvid,
	INVID_HEARD,
	INVID_UNHEARD,
	type InvidLooping,
	type InvidPlay
} from '../core/audio/invid';
import type { InvidVoice } from '../core/audio/invidPick';
import { SYNTH_RATE } from '../core/audio/invidSynth';
import { voiceParts, type InvidSound } from '../core/audio/invidVoices';
import type { InvidAct } from '../core/earth/invidActs';
import type { Scout } from '../core/earth/scout';
import type { EngineAudio } from './engineAudio';

/** Seconds a loop follows its Scout over, and comes and goes in. */
const FOLLOW_S = 0.06;
const GOES_S = 0.18;
/** The sounds are made this long at a time (ms), then the page has its turn. */
const TURN_MS = 6;

export interface InvidAudio {
	/** Its sounds are made: until then today's play. */
	readonly ready: boolean;
	/** What the Scouts did this step; heard at the next frame. */
	step(acts: readonly InvidAct[] | undefined): void;
	/** Every frame: the run's clock (ms), the Scouts and the ear. Null `scouts` silences them: paused, or the run over. */
	frame(clock: number, scouts: readonly Scout[] | null, ear: Ear | null): void;
	/** What has played, and what goes on now, for the checks. */
	readonly heard: { readonly plays: Readonly<Record<string, number>>; readonly loops: number };
}

interface Out {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
}

export function createInvidAudio(
	engine: Pick<EngineAudio, 'bus'>,
	voice: InvidVoice,
	{
		lowPower = false,
		random = Math.random,
		later = (work: () => void) => void setTimeout(work, 0),
		now = () => performance.now()
	}: {
		readonly lowPower?: boolean;
		readonly random?: () => number;
		/** Runs `work` once the page has had a turn. */
		readonly later?: (work: () => void) => void;
		/** Only how long the making has held the page. */
		readonly now?: () => number;
	} = {}
): InvidAudio {
	const parts = voiceParts(voice);
	const pcm = new Map<string, Float32Array>();
	const make = (k: number) => {
		const until = now() + TURN_MS;
		do {
			const part = parts[k++];
			if (!part) return;
			pcm.set(`${part.name}:${part.take}`, part.pcm());
		} while (now() < until);
		later(() => make(k));
	};
	later(() => make(0));

	let made: BaseAudioContext | null = null;
	let buffers = new Map<string, AudioBuffer>();
	let sounding = new Map<InvidSound, { out: Out; level: number }[]>();
	let loops = new Map<string, Out>();
	let state = INVID_UNHEARD;
	let acts: InvidAct[] = [];
	const plays: Record<string, number> = {};

	const bufferOf = (ctx: BaseAudioContext, key: string): AudioBuffer | null => {
		const had = buffers.get(key);
		if (had) return had;
		const samples = pcm.get(key);
		if (!samples) return null;
		const buffer = ctx.createBuffer(1, samples.length, SYNTH_RATE);
		buffer.getChannelData(0).set(samples);
		buffers.set(key, buffer);
		return buffer;
	};

	function start(
		ctx: BaseAudioContext,
		to: AudioNode,
		buffer: AudioBuffer,
		at: Pick<InvidPlay, 'gain' | 'pan' | 'rate'>,
		loop: boolean
	): Out {
		const t = ctx.currentTime;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = loop;
		source.playbackRate.value = at.rate;
		const gain = ctx.createGain();
		gain.gain.value = loop ? 0 : at.gain;
		if (loop) gain.gain.setTargetAtTime(at.gain, t, GOES_S / 3);
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		source.connect(gain);
		if (pan) {
			pan.pan.value = at.pan;
			gain.connect(pan).connect(to);
		} else gain.connect(to);
		// Each loop comes in at a place of its own, so two never go in step.
		source.start(t, loop ? random() * buffer.duration : 0);
		return { source, gain, pan };
	}
	const loosen = ({ source, gain, pan }: Out) => {
		for (const node of [source, gain, pan]) node?.disconnect();
	};
	const letGo = (ctx: BaseAudioContext, out: Out, overS: number) => {
		const t = ctx.currentTime;
		out.gain.gain.cancelScheduledValues(t);
		out.gain.gain.setTargetAtTime(0, t, overS / 3);
		out.source.stop(t + overS * 2);
	};

	function play(ctx: BaseAudioContext, to: AudioNode, p: InvidPlay) {
		const buffer = bufferOf(ctx, `${p.sound}:${p.take}`);
		if (!buffer) return;
		const on = sounding.get(p.sound) ?? [];
		const cap = INVID_HEARD.sounds[p.sound].voices[lowPower ? 'lowPower' : 'desktop'];
		const takes = admitVoice(
			on.map((v) => v.level),
			p.gain,
			cap
		);
		if (takes === null) return;
		if (takes >= 0) letGo(ctx, on.splice(takes, 1)[0]!.out, 0.02);
		const one = { out: start(ctx, to, buffer, p, false), level: p.gain };
		on.push(one);
		sounding.set(p.sound, on);
		one.out.source.onended = () => {
			const k = on.indexOf(one);
			if (k >= 0) on.splice(k, 1);
			loosen(one.out);
		};
		plays[p.sound] = (plays[p.sound] ?? 0) + 1;
	}

	function keepOn(ctx: BaseAudioContext, to: AudioNode, wanted: readonly InvidLooping[]) {
		const t = ctx.currentTime;
		for (const [key, out] of loops) {
			if (wanted.some((w) => w.key === key)) continue;
			loops.delete(key);
			out.source.onended = () => loosen(out);
			letGo(ctx, out, GOES_S);
		}
		for (const w of wanted) {
			const on = loops.get(w.key);
			if (on) {
				on.gain.gain.setTargetAtTime(w.gain, t, FOLLOW_S);
				on.pan?.pan.setTargetAtTime(w.pan, t, FOLLOW_S);
				// Hive's moan climbs, it does not jump.
				on.source.playbackRate.setTargetAtTime(w.rate, t, 0.25);
				continue;
			}
			const buffer = bufferOf(ctx, `${w.loop}:0`);
			if (buffer) loops.set(w.key, start(ctx, to, buffer, w, true));
		}
	}

	return {
		get ready() {
			return pcm.size === parts.length;
		},
		step(did) {
			if (did && pcm.size === parts.length) acts.push(...did);
		},
		frame(clock, scouts, ear) {
			const did = acts;
			acts = [];
			const bus = engine.bus();
			if (!bus || pcm.size < parts.length) return;
			const { ctx } = bus;
			if (made !== ctx) {
				made = ctx;
				buffers = new Map();
				sounding = new Map();
				loops = new Map();
			}
			// A suspended context (a hidden tab) keeps what it had, and none of what went by.
			if (ctx.state !== 'running' || (!scouts?.length && !loops.size)) return;
			const heard = hearInvid(state, clock, did, scouts ?? [], scouts ? ear : null, {
				voice,
				lowPower,
				random
			});
			state = heard.state;
			const to = bus.outside ?? bus.out;
			for (const p of heard.plays) play(ctx, to, p);
			keepOn(ctx, to, heard.loops);
		},
		get heard() {
			return { plays, loops: loops.size };
		}
	};
}
