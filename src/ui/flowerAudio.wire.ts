/**
 * Page wiring for David's Flowers of Life recordings on Earth (#3459, #3721):
 * brushing through the vines, and pulling at a pod while the hold fills.
 * `rustleAudio.wire.ts` holds it, not `soundWires.ts`: a brush plays David's
 * take or the made rustle, never both.
 */
import type { EngineAudio } from './engineAudio';
import { lazySound } from './lazySound';
import { frameSoundEnded, type SoundFrameCtx, type SoundWire } from './soundWire';

export interface FlowerWire extends SoundWire {
	/** Plays the next brush take; false before it decodes, so the caller plays the rustle. */
	brush(): boolean;
	frame(ctx: SoundFrameCtx): void;
	reset(): void;
}

export function wireFlowerAudio(engine: EngineAudio): FlowerWire {
	const flower = lazySound(
		() => import('./flowerAudio').then(({ createFlowerAudio }) => createFlowerAudio(engine)),
		'Flower of Life sounds unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		brush: () => flower.want()?.brush() ?? false,
		frame(ctx) {
			const { run, inCity, paused, layout } = ctx;
			// Only the Earth town grows them, so nowhere else fetches a clip.
			if (!layout?.flowers?.length || frameSoundEnded(ctx)) {
				flower.current?.pull(false);
				return;
			}
			const audio = flower.want();
			audio?.warm();
			const live = inCity && !paused;
			audio?.pull(live && (run.cells?.pull?.heldMs ?? 0) > 0);
		},
		reset() {
			flower.current?.stop();
		}
	};
}
