// The player's rounds landing on a foe (#3128): core/audio/hitRing says which
// sound, how near and on which side; this plays it on the engine's bus, so the
// Sound mute, the MIA hush, the tunnel and the hidden-tab suspend cover it. The
// clank is David's car crunch, cut short; the shield's tick is synthesised.
import { cityGain } from '../core/audio/city';
import { HIT_RING, type HitRing } from '../core/audio/hitRing';
import { CITY_URLS } from './cityAudio';
import type { EngineAudio } from './engineAudio';

const { clank: CLANK, tick: TICK } = HIT_RING;

export interface HitRingAudio {
	/** Plays one; false when nothing can sound, or enough already do. */
	ring(ring: HitRing): boolean;
}

export function createHitRingAudio(
	engine: Pick<EngineAudio, 'bus'>,
	canPlayOgg = () => new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== ''
): HitRingAudio {
	let made: BaseAudioContext | null = null;
	let clips: (AudioBuffer | null)[] = [];
	let sounding = 0;

	function load(ctx: BaseAudioContext) {
		if (made === ctx) return;
		made = ctx;
		sounding = 0;
		const mine: (AudioBuffer | null)[] = (clips = CLANK.clips.map(() => null));
		const ogg = canPlayOgg();
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		CLANK.clips.forEach((clip, i) => {
			const urls = CITY_URLS[clip];
			get(ogg ? urls.ogg : urls.aac)
				.catch(() => get(ogg ? urls.aac : urls.ogg))
				.then((buffer) => (mine[i] = buffer))
				.catch((error: unknown) => console.warn(`Hit sound ${clip} unavailable:`, error));
		});
	}

	const bus0 = engine.bus();
	if (bus0) load(bus0.ctx);

	return {
		ring({ on, near, pan, take }) {
			const bus = engine.bus();
			if (!bus) return false;
			const { ctx } = bus;
			load(ctx);
			if (ctx.state !== 'running' || sounding >= HIT_RING.voices) return false;
			const clip = on === 'hull' ? clips[take] : null;
			if (on === 'hull' && !clip) return false;
			const t = ctx.currentTime;
			const level = ctx.createGain();
			const nodes: AudioNode[] = [level];
			const sources: AudioScheduledSourceNode[] = [];
			let end: number;
			if (clip) {
				const peak = near * cityGain(CLANK.clips[take]!, CLANK.lufs);
				end = t + CLANK.holdS + CLANK.fadeS;
				level.gain.setValueAtTime(peak, t);
				level.gain.setValueAtTime(peak, t + CLANK.holdS);
				level.gain.linearRampToValueAtTime(0, end);
				const source = ctx.createBufferSource();
				source.buffer = clip;
				source.playbackRate.value = CLANK.rate;
				sources.push(source);
			} else {
				const peak = near * TICK.gain;
				end = t + TICK.fadeS;
				level.gain.setValueAtTime(peak, t);
				level.gain.exponentialRampToValueAtTime(peak / 1000, end);
				for (const hz of TICK.hz) {
					const tone = ctx.createOscillator();
					tone.frequency.value = hz;
					sources.push(tone);
				}
			}
			const out = bus.outside ?? bus.out;
			if (typeof ctx.createStereoPanner === 'function') {
				const panner = ctx.createStereoPanner();
				panner.pan.value = pan;
				level.connect(panner).connect(out);
				nodes.push(panner);
			} else level.connect(out);
			sounding++;
			for (const source of sources) {
				source.connect(level);
				source.start(t);
				source.stop(end);
			}
			// They stop together, so the last one's word stands for both.
			sources.at(-1)!.onended = () => {
				if (made === ctx) sounding--;
				for (const n of [...sources, ...nodes]) n.disconnect();
			};
			return true;
		}
	};
}
