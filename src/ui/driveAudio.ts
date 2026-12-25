// The driven car's sounds (#810): David's car sounds, played on the engine's
// bus so the Sound mute, the MIA hush and the hidden-tab suspend cover them.
// core/audio/drive says what plays for each step's `drive` event and how the
// idle loop follows the car; this fetches and decodes the files, keeps the
// idle voice, and plays. Render only reacts: nothing here decides what the
// car did.
import loops from '../../assets/audio/sfx/loops.json';
import {
	DRIVE_CLIP_NAMES,
	DRIVE_SOUND,
	IDLE_CLIP_NAMES,
	driveCues,
	type DriveClip,
	type DriveHeard,
	type IdleClip
} from '../core/audio/drive';
import { CITY_CLIPS, type CityClip } from '../core/audio/city';
import { CITY_URLS } from './cityAudio';
import type { EngineAudio } from './engineAudio';

const FILES = import.meta.glob(
	'../../assets/audio/sfx/{car_door_slam,car_ignition_*,car_accelerate_*,car_engine_sputtering_*,car_scrape_*,tire_squeal_*,car_idling_loop,truck_idling_loop}.{ogg,m4a}',
	{ query: '?url', import: 'default', eager: true }
) as Record<string, string>;

type Clip = DriveClip | IdleClip;

/** Each clip's built URLs (tools/audio/sfx-loops): the OGG and its AAC twin for Safari. */
export function driveUrls(
	files: Readonly<Record<string, string>> = FILES
): Record<Clip, { ogg: string; aac: string }> {
	const out = {} as Record<Clip, { ogg: string; aac: string }>;
	for (const name of [...DRIVE_CLIP_NAMES, ...IDLE_CLIP_NAMES]) {
		const find = (ext: string) =>
			Object.entries(files).find(([path]) => path.endsWith(`/${name}.${ext}`))?.[1];
		const ogg = find('ogg');
		const aac = find('m4a');
		if (ogg && aac) out[name] = { ogg, aac };
	}
	return out;
}

/** The car's damage crunch on a crash or a hit: the city's car clips (core/audio/city). */
const CRUNCH: readonly CityClip[] = ['car_damage_1', 'car_damage_2'];
/** Where the crunch lands at the ear, LUFS: the city's car crumpling is -22 from the street. */
const CRUNCH_LUFS = -20;

export interface DriveAudio {
	/** Fetches the clips ahead of the first press. */
	warm(): void;
	/** One step's drive event; `pick` (the run's step count) chooses the takes. */
	step(heard: DriveHeard, pick: number, crash: number): void;
	/** The engine dying of an empty tank (#2897). */
	sputter(pick: number): void;
	/** Every frame: the idle loop the driven car wants (core/audio/drive idleVoice), or null for none. */
	frame(voice: { clip: IdleClip; gain: number; rate: number } | null): void;
	/** Which idle loop sounds now, for the checks; null for none. */
	readonly idling: IdleClip | null;
}

export function createDriveAudio(engine: Pick<EngineAudio, 'bus'>): DriveAudio {
	const urls = driveUrls();
	let made: AudioContext | null = null;
	const buffers = new Map<Clip | CityClip, AudioBuffer>();
	let idle: {
		clip: IdleClip;
		source: AudioBufferSourceNode;
		gain: GainNode;
	} | null = null;
	/** Context seconds before which another squeal or scrape waits. */
	let squealUntil = 0;
	let scrapeUntil = 0;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		idle = null;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		const all: [Clip | CityClip, { ogg: string; aac: string }][] = [
			...(Object.entries(urls) as [Clip, { ogg: string; aac: string }][]),
			...CRUNCH.map((c): [CityClip, { ogg: string; aac: string }] => [c, CITY_URLS[c]])
		];
		for (const [name, u] of all)
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(name, buffer);
				})
				.catch((error: unknown) => console.warn(`Car sound ${name} unavailable:`, error));
	}

	function play(
		ctx: AudioContext,
		out: AudioNode,
		clip: Clip | CityClip,
		level: number,
		delayS = 0
	) {
		const buffer = buffers.get(clip);
		if (!buffer) return;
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
		source.start(ctx.currentTime + delayS);
	}

	function stopIdle(ctx: AudioContext) {
		if (!idle) return;
		const t = ctx.currentTime;
		const g = idle.gain.gain;
		g.cancelScheduledValues(t);
		g.setValueAtTime(g.value, t);
		g.linearRampToValueAtTime(0, t + DRIVE_SOUND.glideS * 2);
		idle.source.stop(t + DRIVE_SOUND.glideS * 2 + 0.01);
		idle = null;
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(heard, pick, crash) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const now = ctx.currentTime;
			const said = driveCues(heard, pick, {
				squealing: now < squealUntil,
				scraping: now < scrapeUntil,
				crash
			});
			for (const c of said.cues) play(ctx, out, c.clip, c.gain, c.delayS);
			if (said.squeal) squealUntil = now + DRIVE_SOUND.squealGapS;
			if (said.scrape) scrapeUntil = now + DRIVE_SOUND.scrapeGapS;
			if (said.crunch) {
				const clip = CRUNCH[((pick % CRUNCH.length) + CRUNCH.length) % CRUNCH.length]!;
				play(ctx, out, clip, 10 ** ((CRUNCH_LUFS - CITY_CLIPS[clip].lufs) / 20));
			}
		},
		sputter(pick) {
			const bus = engine.bus();
			if (!bus || bus.ctx.state !== 'running') return;
			load(bus.ctx);
			for (const c of driveCues({ step: { slide: 0, died: true } }, pick).cues)
				play(bus.ctx, bus.out, c.clip, c.gain, c.delayS);
		},
		frame(voice) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			if (!voice) {
				stopIdle(ctx);
				return;
			}
			load(ctx);
			if (idle && idle.clip !== voice.clip) stopIdle(ctx);
			if (!idle) {
				const buffer = buffers.get(voice.clip);
				if (!buffer) return;
				const at = loops[voice.clip];
				const source = ctx.createBufferSource();
				source.buffer = buffer;
				source.loop = true;
				source.loopStart = at.start;
				source.loopEnd = at.end;
				const gain = ctx.createGain();
				gain.gain.setValueAtTime(0, ctx.currentTime);
				source.connect(gain);
				gain.connect(out);
				source.onended = () => {
					source.disconnect();
					gain.disconnect();
				};
				source.playbackRate.setValueAtTime(voice.rate, ctx.currentTime);
				source.start(ctx.currentTime, at.start);
				idle = { clip: voice.clip, source, gain };
			}
			const t = ctx.currentTime;
			idle.gain.gain.setTargetAtTime(voice.gain, t, DRIVE_SOUND.glideS / 3);
			idle.source.playbackRate.setTargetAtTime(voice.rate, t, DRIVE_SOUND.glideS / 3);
		},
		get idling() {
			return idle?.clip ?? null;
		}
	};
}
