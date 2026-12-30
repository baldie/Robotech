/**
 * Page wiring for scrap's sounds (#3438, #3465, ./scrapAudio): loaded on Earth
 * only (where `run.scrap` exists), never in Macross City or space.
 */
import { STEP_MS } from '../core/loop';
import { lazySound } from './lazySound';
import { frameSoundEnded, runSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireScrapAudio({ engine }: SoundWireDeps): SoundWire {
	const scrap = lazySound(
		() => import('./scrapAudio').then(({ createScrapAudio }) => createScrapAudio(engine)),
		'Scrap sounds unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		step({ step, run, rules }) {
			if (!step.scrap && !scrap.current?.working) return;
			const audio = scrap.want();
			if (!audio) return;
			if (runSoundEnded(run, rules) || run.death.mia) {
				audio.stopWork();
				return;
			}
			audio.step(step.scrap, Math.round(step.run.clock / STEP_MS));
		},
		frame(ctx) {
			if (!ctx.run.scrap) {
				scrap.current?.stop();
				return;
			}
			scrap.want()?.warm();
			if (ctx.paused || frameSoundEnded(ctx) || ctx.run.death.mia) {
				scrap.current?.stopWork();
			}
		},
		reset() {
			scrap.current?.stop();
		}
	};
}
