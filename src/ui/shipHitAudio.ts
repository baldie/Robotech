// The boom of a hit on the hull outside (#743): core/audio/shipBoom's numbers,
// played on the engine's bus so the Sound mute, the MIA hush and the
// hidden-tab suspend cover it. David's heavy_concrete_damage, pitched down and
// low-passed, over a synthesised sub; the clip is fetched when the feature is
// first armed, so the first hit has it.
import { SHIP_BOOM } from '../core/audio/shipBoom';
import { CITY_URLS } from './cityAudio';
import type { EngineAudio } from './engineAudio';

export interface ShipHitAudio {
	/** Fetches the clip ahead of the first hit. */
	warm(): void;
	/** One boom, now. Unheard before the launch press built the bus, or while it is suspended. */
	boom(): void;
}

export function createShipHitAudio(engine: Pick<EngineAudio, 'bus'>): ShipHitAudio {
	let made: AudioContext | null = null;
	let clip: AudioBuffer | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		clip = null;
		const urls = CITY_URLS[SHIP_BOOM.clip];
		const ogg = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		get(ogg ? urls.ogg : urls.aac)
			.catch(() => get(ogg ? urls.aac : urls.ogg))
			.then((buffer) => {
				if (made === ctx) clip = buffer;
			})
			.catch((error: unknown) => console.warn('Ship hit sound unavailable:', error));
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		boom() {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const t = ctx.currentTime;
			// The sub: felt more than heard, the hull's own weight.
			const { sub } = SHIP_BOOM;
			const osc = ctx.createOscillator();
			osc.type = 'sine';
			osc.frequency.setValueAtTime(sub.fromHz, t);
			osc.frequency.exponentialRampToValueAtTime(sub.toHz, t + sub.sweepS);
			const subGain = ctx.createGain();
			subGain.gain.setValueAtTime(0, t);
			subGain.gain.linearRampToValueAtTime(sub.peak, t + sub.riseS);
			subGain.gain.setTargetAtTime(0, t + sub.riseS, sub.decayS);
			osc.connect(subGain);
			subGain.connect(out);
			osc.start(t);
			osc.stop(t + sub.lengthS);
			osc.onended = () => {
				osc.disconnect();
				subGain.disconnect();
			};
			// David's crash, far down and through the hull: what a phone's speaker hears.
			if (!clip) return;
			const source = ctx.createBufferSource();
			source.buffer = clip;
			source.playbackRate.value = SHIP_BOOM.rate;
			const filter = ctx.createBiquadFilter();
			filter.type = 'lowpass';
			filter.frequency.value = SHIP_BOOM.lowpassHz;
			filter.Q.value = 0.7;
			const gain = ctx.createGain();
			gain.gain.setValueAtTime(SHIP_BOOM.gain, t);
			gain.gain.setValueAtTime(SHIP_BOOM.gain, t + SHIP_BOOM.fadeAtS);
			gain.gain.linearRampToValueAtTime(0, t + SHIP_BOOM.fadeAtS + SHIP_BOOM.fadeS);
			source.connect(filter);
			filter.connect(gain);
			gain.connect(out);
			source.start(t);
			source.stop(t + SHIP_BOOM.fadeAtS + SHIP_BOOM.fadeS + 0.05);
			source.onended = () => {
				source.disconnect();
				filter.disconnect();
				gain.disconnect();
			};
		}
	};
}
