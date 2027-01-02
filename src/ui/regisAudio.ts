// The Regis's voice (#3917): David's lines, played whole and with no effect added, from the
// Invid she is in. core/audio/regisVoice says how loud and from which side. They play on a
// fader of their own, which no wall muffles and which all else dips under (#4164,
// `EngineAudio.duck`); a word on a player going down on one past the MIA hush (#637), which
// is on the rest by then.
//
// The files are fetched a few at a time and kept as they are; a line is decoded as she says it,
// for 71 of them decoded would be some 40 MB.
import {
	regisGain,
	regisHeard,
	REGIS_CLIPS,
	REGIS_VOICE,
	type RegisClip
} from '../core/audio/regisVoice';
import type { Ear } from '../core/audio/intruder';
import type { RegisSaid } from '../core/earth/regis';
import { ALARM, cueOf, REGIS_WORDS, SEARCH_ORDER } from '../core/earth/regisLines';
import type { Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

const files = (found: Record<string, unknown>) =>
	new Map(Object.entries(found).map(([path, url]) => [/(\w+)\.\w+$/.exec(path)![1]!, String(url)]));
const oggs = files(
	import.meta.glob('../../assets/audio/sfx/regis_*.ogg', {
		eager: true,
		query: '?url',
		import: 'default'
	})
);
const aacs = files(
	import.meta.glob('../../assets/audio/sfx/regis_*.m4a', {
		eager: true,
		query: '?url',
		import: 'default'
	})
);
const CLIPS = Object.keys(REGIS_CLIPS) as RegisClip[];

/** Each line's built URLs: the OGG, and its AAC twin for Safari. */
export const REGIS_URLS = Object.fromEntries(
	CLIPS.map((clip) => [clip, { ogg: oggs.get(clip)!, aac: aacs.get(clip)! }])
) as Readonly<Record<RegisClip, { readonly ogg: string; readonly aac: string }>>;
export const lazySfx = REGIS_URLS;

const EVERY = REGIS_WORDS.map((w) => w.clip as RegisClip).reverse();

/** Files on their way at once. */
const AT_ONCE = 3;

export interface RegisAudio {
	/**
	 * Fetches the lines once there is a bus: from the first press to play. The opening's `order`
	 * alone (#4330) needs none: it is fetched behind the loading card (#4500), and her cry in the
	 * opening (#4505) after it, which nothing waits for. Settles when the rest of what it asked
	 * for is in, or has failed.
	 */
	warm(order?: boolean): Promise<void>;
	/** What a step had her start, end and cut short. */
	step(said: readonly RegisSaid[], ear: Ear | null): void;
	/** Follows the Invid she is in; `paused` holds the line where it is. */
	frame(at: (who: number) => Vec3 | undefined, ear: Ear | null, paused: boolean): void;
	/** Silence. */
	stop(): void;
	/** The level of all other sound under her (0 to 1), the music's too: what it is to go to, not where it has got to. */
	readonly duck: number;
	/** The lines begun, and the last of them, for a headless check. */
	readonly heard: { readonly plays: number; readonly clip: RegisClip | null };
}

/** The line being said. */
interface Voice {
	readonly clip: RegisClip;
	readonly who: number;
	readonly own: boolean;
	at: Vec3;
	buffer: AudioBuffer | null;
	/** Seconds of it already played before it was last taken up. */
	played: number;
	since: number;
	nodes: {
		readonly source: AudioBufferSourceNode;
		readonly env: GainNode;
		readonly level: GainNode;
		readonly pan: StereoPannerNode | null;
	} | null;
}

export function createRegisAudio(engine: Pick<EngineAudio, 'bus'>): RegisAudio {
	const bytes = new Map<RegisClip, ArrayBuffer>();
	const asked = new Set<RegisClip>();
	let voice: Voice | null = null;
	let held = false;
	let level = 0;
	let plays = 0;
	let last: RegisClip | null = null;
	/** When she last stopped speaking (context seconds): another line at once finds the rest still down. */
	let quietAt = -Infinity;

	async function fetchThese(left: RegisClip[]) {
		if (!left.length) return;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return response.arrayBuffer();
		};
		const some = async () => {
			for (let clip = left.shift(); clip; clip = left.shift()) {
				const { ogg, aac } = REGIS_URLS[clip];
				const [first, second] = vorbis ? [ogg, aac] : [aac, ogg];
				try {
					bytes.set(clip, await get(first).catch(() => get(second)));
				} catch (error) {
					console.warn(`The Regis's line ${clip} is unavailable:`, error);
				}
			}
		};
		await Promise.all(Array.from({ length: AT_ONCE }, some));
	}

	/** Fades the line out where it is; `played` then says how much of it was heard. */
	function hush(v: Voice) {
		const { nodes } = v;
		const ctx = engine.bus()?.ctx;
		if (!nodes || !ctx) return;
		v.nodes = null;
		const t = ctx.currentTime;
		v.played += t - v.since;
		nodes.env.gain.cancelScheduledValues(t);
		nodes.env.gain.setValueAtTime(1, t);
		nodes.env.gain.linearRampToValueAtTime(0, t + REGIS_VOICE.cutS);
		nodes.source.stop(t + REGIS_VOICE.cutS);
	}

	/** The line is over, or cut short: one more may follow at once. */
	function done() {
		if (voice?.nodes) quietAt = engine.bus()?.ctx.currentTime ?? -Infinity;
		voice = null;
		level = 0;
	}
	function cut() {
		const v = voice;
		done();
		if (v) hush(v);
	}
	function stop() {
		cut();
		quietAt = -Infinity;
	}

	/** Plays the line on from where it had got to. */
	function play(v: Voice, ear: Ear | null) {
		const bus = engine.bus();
		if (!bus || !v.buffer || v.nodes) return;
		const { ctx } = bus;
		const t = ctx.currentTime;
		const heard = regisHeard(v.at, ear);
		const source = ctx.createBufferSource();
		source.buffer = v.buffer;
		const env = ctx.createGain();
		env.gain.setValueAtTime(0, t);
		env.gain.linearRampToValueAtTime(1, t + REGIS_VOICE.fadeInS);
		const gain = ctx.createGain();
		gain.gain.value = regisGain(v.clip) * heard.level;
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		const to = (v.own ? bus.lastWord : bus.voice) ?? bus.out;
		source.connect(env);
		env.connect(gain);
		if (pan) {
			pan.pan.value = heard.pan;
			gain.connect(pan);
			pan.connect(to);
		} else gain.connect(to);
		const nodes = { source, env, level: gain, pan };
		v.nodes = nodes;
		v.since = t;
		({ level } = heard);
		source.onended = () => {
			for (const node of [source, env, gain, pan]) node?.disconnect();
			// Said to its end.
			if (voice === v && v.nodes === nodes) done();
		};
		source.start(t, v.played);
	}

	function begin(said: RegisSaid, ear: Ear | null) {
		cut();
		const ctx = engine.bus()?.ctx;
		const clip = cueOf(said.moment).lines[said.line]!.clip as RegisClip;
		const file = bytes.get(clip);
		if (!ctx || !file || ctx.state !== 'running') return;
		const v: Voice = {
			...{ clip, who: said.who, own: said.moment === 'fallen', at: said.at },
			...{ buffer: null, played: 0, since: 0, nodes: null }
		};
		voice = v;
		// A copy: decoding takes the bytes it is given.
		ctx.decodeAudioData(file.slice(0)).then(
			(buffer) => {
				// Cut short, or another begun, before it was ready.
				if (voice !== v) return;
				v.buffer = buffer;
				plays++;
				last = clip;
				if (!held) play(v, ear);
			},
			(error: unknown) => {
				if (voice === v) voice = null;
				console.warn(`The Regis's line ${clip} could not be decoded:`, error);
			}
		);
	}

	return {
		async warm(order = false) {
			if (!order && !engine.bus()) return;
			// The most pressing first: on a slow line the rest may not be here in time.
			const fresh = (clips: readonly RegisClip[]) => {
				const left = clips.filter((clip) => !asked.has(clip));
				for (const clip of left) asked.add(clip);
				return left;
			};
			await fetchThese(fresh(order ? [SEARCH_ORDER.clip as RegisClip] : EVERY));
			if (order) void fetchThese(fresh([ALARM.clip as RegisClip]));
		},
		step(said, ear) {
			for (const it of said) {
				if (it.kind === 'starts') begin(it, ear);
				// One that is over plays out by itself: the line is as long as the recording.
				else if (it.kind === 'cut') cut();
			}
		},
		frame(at, ear, paused) {
			held = paused;
			const ctx = engine.bus()?.ctx;
			if (!ctx) return;
			const t = ctx.currentTime;
			if (voice) {
				voice.at = at(voice.who) ?? voice.at;
				if (paused) hush(voice);
				else if (!voice.nodes) play(voice, ear);
				else {
					const heard = regisHeard(voice.at, ear);
					const { level: gain, pan } = voice.nodes;
					gain.gain.setTargetAtTime(regisGain(voice.clip) * heard.level, t, REGIS_VOICE.followS);
					pan?.pan.setTargetAtTime(heard.pan, t, REGIS_VOICE.followS);
					({ level } = heard);
				}
			}
		},
		stop,
		get duck() {
			const { duck, faint } = REGIS_VOICE;
			const now = engine.bus()?.ctx.currentTime ?? Infinity;
			// Paused, she says nothing, and the menu's sounds are as ever.
			const speaks = !!voice?.nodes && level >= faint;
			const more = !held && !voice?.nodes && now - quietAt < duck.holdS;
			return speaks || more ? duck.level : 1;
		},
		get heard() {
			return { plays, clip: last };
		}
	};
}
