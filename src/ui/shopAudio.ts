// The shop's purchase audio (#2178): plays David's purchase_completed and
// purchase_failed clips on the engine's bus so the Sound mute and hidden-tab
// suspend cover them. core/audio/shop decides which clip plays from step.store.
import completedOgg from '../../assets/audio/sfx/purchase_completed.ogg?url';
import completedAac from '../../assets/audio/sfx/purchase_completed.m4a?url';
import failedOgg from '../../assets/audio/sfx/purchase_failed.ogg?url';
import failedAac from '../../assets/audio/sfx/purchase_failed.m4a?url';
import { shopCue, type ShopClip } from '../core/audio/shop';
import type { RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const SHOP_URLS: Readonly<Record<ShopClip, { ogg: string; aac: string }>> = {
	purchase_completed: { ogg: completedOgg, aac: completedAac },
	purchase_failed: { ogg: failedOgg, aac: failedAac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = SHOP_URLS;

export interface ShopAudio {
	/** Fetches the clips once the bus exists, ahead of the first purchase. */
	warm(): void;
	/** One step's `store` event: plays the completed or failed cue once when triggered. */
	step(store: RunStep['store']): void;
}

export function createShopAudio(engine: Pick<EngineAudio, 'bus'>): ShopAudio {
	const buffers = new Map<ShopClip, AudioBuffer>();
	let made: AudioContext | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(SHOP_URLS) as ShopClip[]) {
			const u = SHOP_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Shop sound ${clip} unavailable:`, error));
		}
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(store) {
			const cue = shopCue(store);
			if (!cue) return;
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const buffer = buffers.get(cue.clip);
			if (!buffer) return;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const gain = ctx.createGain();
			gain.gain.value = cue.gain;
			source.connect(gain);
			gain.connect(out);
			source.onended = () => {
				source.disconnect();
				gain.disconnect();
			};
			source.start();
		}
	};
}
