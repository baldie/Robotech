/**
 * Page wiring for David's Flowers of Life recordings on Earth (#3459, #3721):
 * brushing through the vines, and pulling at a pod while the hold fills. And the
 * pod coming away into the hand, which is made in code (`flowerPodAudio.ts`).
 * `rustleAudio.wire.ts` holds it, not `soundWires.ts`: a brush plays David's
 * take or the made rustle, never both.
 */
import type { EngineAudio } from './engineAudio';
import { lazySound } from './lazySound';
import {
	frameSoundEnded,
	type SoundFrameCtx,
	type SoundStepCtx,
	type SoundWire
} from './soundWire';

export interface FlowerWire extends SoundWire {
	/** Plays the next brush take; false before it decodes, so the caller plays the rustle. */
	brush(): boolean;
	step(ctx: Pick<SoundStepCtx, 'step'>): void;
	frame(ctx: SoundFrameCtx): void;
	reset(): void;
}

export function wireFlowerAudio(engine: EngineAudio): FlowerWire {
	const flower = lazySound(
		() => import('./flowerAudio').then(({ createFlowerAudio }) => createFlowerAudio(engine)),
		'Flower of Life sounds unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	const pod = lazySound(
		() => import('./flowerPodAudio').then((loaded) => loaded.createFlowerPodAudio(engine)),
		'Flower of Life pod sounds unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		step({ step }) {
			if (step.flowers) pod.want()?.tear();
		},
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
			pod.want()?.warm();
			const live = inCity && !paused;
			audio?.pull(live && (run.cells?.pull?.heldMs ?? 0) > 0);
		},
		reset() {
			flower.current?.stop();
			pod.current?.stop();
		}
	};
}
