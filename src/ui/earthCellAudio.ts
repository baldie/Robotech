// Protoculture canisters and droplets on Earth, heard (#3457): David's own
// recordings played on the engine's bus (covered by the Sound mute, hidden-tab
// suspend and MIA hush). core/audio/earthCells decides which clip, gain, take
// turn, droplet grouping, pour pitch and crack pan apply; this fetches,
// decodes and keeps the active voices.
import pickupOgg from '../../assets/audio/sfx/earth_canister_pickup.ogg?url';
// Under Vite's 4 KB inline limit: kept a file so audio:check can fetch it.
import pickupAac from '../../assets/audio/sfx/earth_canister_pickup.m4a?url&no-inline';
import dropletsOgg from '../../assets/audio/sfx/earth_droplets.ogg?url';
import dropletsAac from '../../assets/audio/sfx/earth_droplets.m4a?url';
import pourOgg from '../../assets/audio/sfx/earth_pour_loop.ogg?url';
import pourAac from '../../assets/audio/sfx/earth_pour_loop.m4a?url';
import throw1Ogg from '../../assets/audio/sfx/earth_canister_throw_1.ogg?url';
import throw1Aac from '../../assets/audio/sfx/earth_canister_throw_1.m4a?url';
import throw2Ogg from '../../assets/audio/sfx/earth_canister_throw_2.ogg?url';
import throw2Aac from '../../assets/audio/sfx/earth_canister_throw_2.m4a?url';
import crack1Ogg from '../../assets/audio/sfx/earth_canister_crack_1.ogg?url';
import crack1Aac from '../../assets/audio/sfx/earth_canister_crack_1.m4a?url';
import crack2Ogg from '../../assets/audio/sfx/earth_canister_crack_2.ogg?url';
import crack2Aac from '../../assets/audio/sfx/earth_canister_crack_2.m4a?url';
// The city's fly-by whoosh, already fetched with the engine: a canister lifting off.
import whooshOgg from '../../assets/audio/sfx/whoosh.ogg?url';
import whooshAac from '../../assets/audio/sfx/whoosh.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import {
	CANISTER_FLY,
	EARTH_CELL_SOUND,
	EARTH_CELL_TURNS_IDLE,
	canisterFlyDue,
	canisterFlyGain,
	dropletStreamDue,
	earthCellStepCues,
	pourVoice,
	type EarthCellClip,
	type EarthCellTurns
} from '../core/audio/earthCells';
import type { Ear } from '../core/audio/intruder';
import type { RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const EARTH_CELL_URLS: Readonly<
	Record<EarthCellClip, { readonly ogg: string; readonly aac: string }>
> = {
	earth_canister_pickup: { ogg: pickupOgg, aac: pickupAac },
	earth_droplets: { ogg: dropletsOgg, aac: dropletsAac },
	earth_pour_loop: { ogg: pourOgg, aac: pourAac },
	earth_canister_throw_1: { ogg: throw1Ogg, aac: throw1Aac },
	earth_canister_throw_2: { ogg: throw2Ogg, aac: throw2Aac },
	earth_canister_crack_1: { ogg: crack1Ogg, aac: crack1Aac },
	earth_canister_crack_2: { ogg: crack2Ogg, aac: crack2Aac }
};

/** The whoosh's built URLs; the audio check has it already, from the engine. */
export const CANISTER_FLY_URLS = { ogg: whooshOgg, aac: whooshAac } as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = EARTH_CELL_URLS;

const POUR_LOOP = loops.earth_pour_loop;

/** Which gathered events David's recordings covered on this step (false falls back to synth). */
export interface EarthCellStepHandled {
	readonly pickup: boolean;
	readonly droplet: boolean;
}

export interface EarthCellAudio {
	/** Fetches the clips once the bus exists, ahead of the first pickup or pour on Earth. */
	warm(): void;
	/**
	 * One sim step's `cells` events: plays canister lift-off, pickup, droplet stream,
	 * non-repeating throw whoosh, and spatial non-repeating crack. Reports whether David's
	 * pickup and droplet files handled those events so the caller can fall back
	 * before decode finishes.
	 */
	step(cells: RunStep['cells'], pick: number, ear: Ear | null): EarthCellStepHandled;
	/** Every frame: how full the tank is (0..1) while pouring, or null to fade the loop out. */
	frame(fill: number | null): void;
	/** Stops any active pour loop or droplet voice (on run restart). */
	stop(): void;
	/** Whether `earth_pour_loop` has decoded and is ready to play. */
	readonly pourReady: boolean;
	/** Whether the pour loop is sounding right now, for checks. */
	readonly pouring: boolean;
}

interface ActiveVoice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
}

export function createEarthCellAudio(engine: Pick<EngineAudio, 'bus'>): EarthCellAudio {
	const buffers = new Map<EarthCellClip | 'whoosh', AudioBuffer>();
	let made: AudioContext | null = null;
	let turns: EarthCellTurns = EARTH_CELL_TURNS_IDLE;
	let pour: ActiveVoice | null = null;
	let dropletVoice: ActiveVoice | null = null;
	let lastDropletAt: number | null = null;
	let lastFlyAt: number | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		pour = null;
		dropletVoice = null;
		lastDropletAt = null;
		lastFlyAt = null;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		const all = { ...EARTH_CELL_URLS, whoosh: CANISTER_FLY_URLS };
		for (const clip of Object.keys(all) as (keyof typeof all)[]) {
			const u = all[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) =>
					console.warn(`Earth Protoculture sound ${clip} unavailable:`, error)
				);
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

	function playOneShot(
		ctx: AudioContext,
		out: AudioNode,
		buffer: AudioBuffer,
		level: number,
		pan?: number
	): ActiveVoice {
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		const gain = ctx.createGain();
		gain.gain.value = level;
		const panner =
			pan !== undefined && typeof ctx.createStereoPanner === 'function'
				? ctx.createStereoPanner()
				: null;
		source.connect(gain);
		if (panner && pan !== undefined) {
			panner.pan.setValueAtTime(pan, ctx.currentTime);
			gain.connect(panner);
			panner.connect(out);
		} else {
			gain.connect(out);
		}
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
			panner?.disconnect();
		};
		source.start(ctx.currentTime);
		return { source, gain };
	}

	/** The whip of air as a canister leaves the ground: a slice of the whoosh, eased in and out. */
	function playFly(ctx: AudioContext, out: AudioNode, buffer: AudioBuffer) {
		const { from, length, rate, fadeInS, fadeOutS } = CANISTER_FLY;
		const t = ctx.currentTime;
		const end = t + length / rate;
		const level = canisterFlyGain();
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.setValueAtTime(rate, t);
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, t);
		gain.gain.linearRampToValueAtTime(level, t + fadeInS);
		gain.gain.setValueAtTime(level, end - fadeOutS);
		gain.gain.linearRampToValueAtTime(0, end);
		source.connect(gain);
		gain.connect(out);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
		};
		source.start(t, from);
		source.stop(end);
	}

	function stopPour(ctx: AudioContext) {
		if (!pour) return;
		const active = pour;
		pour = null;
		fadeVoice(ctx, active, EARTH_CELL_SOUND.pourFadeOutS);
	}

	function stopAll() {
		if (!made) return;
		stopPour(made);
		if (dropletVoice) {
			const active = dropletVoice;
			dropletVoice = null;
			fadeVoice(made, active, EARTH_CELL_SOUND.dropletCutS);
		}
		lastDropletAt = null;
		lastFlyAt = null;
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(cells, pick, ear) {
			if (!cells) return { pickup: false, droplet: false };
			const bus = engine.bus();
			if (!bus) return { pickup: false, droplet: false };
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return { pickup: false, droplet: false };

			const cues = earthCellStepCues(cells, turns, pick, ear);
			turns = cues.turns;

			const whoosh = cells.lifted && buffers.get('whoosh');
			if (whoosh && canisterFlyDue(lastFlyAt, ctx.currentTime)) {
				playFly(ctx, out, whoosh);
				lastFlyAt = ctx.currentTime;
			}

			let pickup = false;
			if (cues.pickup) {
				const buffer = buffers.get(cues.pickup.clip);
				if (buffer) {
					playOneShot(ctx, out, buffer, cues.pickup.gain);
					pickup = true;
				}
			}

			let droplet = false;
			if (cues.droplet) {
				const buffer = buffers.get(cues.droplet.clip);
				if (buffer) {
					droplet = true;
					const now = ctx.currentTime;
					if (dropletStreamDue(lastDropletAt, now)) {
						if (dropletVoice) fadeVoice(ctx, dropletVoice, EARTH_CELL_SOUND.dropletCutS);
						const voice = playOneShot(ctx, out, buffer, cues.droplet.gain);
						dropletVoice = voice;
						const prevOnEnded = voice.source.onended;
						voice.source.onended = () => {
							prevOnEnded?.call(voice.source, new Event('ended'));
							if (dropletVoice === voice) dropletVoice = null;
						};
						lastDropletAt = now;
					}
				}
			}

			if (cues.thrown) {
				const buffer = buffers.get(cues.thrown.clip);
				if (buffer) playOneShot(ctx, out, buffer, cues.thrown.gain);
			}

			for (const crack of cues.cracks) {
				const buffer = buffers.get(crack.clip);
				if (buffer) playOneShot(ctx, out, buffer, crack.gain, crack.pan);
			}

			return { pickup, droplet };
		},
		frame(fill) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			const voice = pourVoice(fill !== null, fill ?? 0);
			if (!voice) {
				stopPour(ctx);
				return;
			}
			if (ctx.state !== 'running') return;
			const t = ctx.currentTime;
			if (pour) {
				pour.source.playbackRate.setTargetAtTime(voice.rate, t, EARTH_CELL_SOUND.pourGlideS);
				return;
			}
			const buffer = buffers.get('earth_pour_loop');
			if (!buffer) return;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.loop = true;
			source.loopStart = POUR_LOOP.start;
			source.loopEnd = POUR_LOOP.end;
			source.playbackRate.setValueAtTime(voice.rate, t);
			const gain = ctx.createGain();
			gain.gain.value = 0;
			gain.gain.setValueAtTime(0, t);
			gain.gain.linearRampToValueAtTime(voice.gain, t + EARTH_CELL_SOUND.pourFadeInS);
			source.connect(gain);
			gain.connect(out);
			source.onended = () => {
				source.disconnect();
				gain.disconnect();
			};
			source.start(t, POUR_LOOP.start);
			pour = { source, gain };
		},
		stop: stopAll,
		get pourReady() {
			return buffers.has('earth_pour_loop');
		},
		get pouring() {
			return !!pour;
		}
	};
}
