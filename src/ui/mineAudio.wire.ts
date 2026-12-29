/**
 * Page wiring for proximity mine plant and arm sounds on Earth (#3458, #3721).
 */
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export default function wireMineAudio(deps: SoundWireDeps): SoundWire {
	const mine = lazySound(
		() => import('./mineAudio').then(({ createMineAudio }) => createMineAudio(deps.engine)),
		'Earth mine sounds are unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		step({ step, ear }) {
			if (step.mines?.planted || step.mines?.armed?.length) mine.want()?.step(step.mines, ear);
		},
		frame({ run }) {
			if (run.mines) mine.want()?.warm();
		},
		reset() {
			mine.current?.stop();
		}
	};
}
