/** Page wiring for scrap's sounds (#3438, ./scrapAudio): fetched with the first part worked at. */
import { lazySound } from './lazySound';
import { runSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireScrapAudio({ engine }: SoundWireDeps): SoundWire {
	const scrap = lazySound(
		() => import('./scrapAudio').then(({ createScrapAudio }) => createScrapAudio(engine)),
		'Scrap sounds unavailable:'
	);
	return {
		step({ step, run, rules }) {
			if (!step.scrap && !scrap.current) return;
			const audio = scrap.want();
			if (runSoundEnded(run, rules)) return audio?.work(false, 0);
			audio?.work(!!step.scrap?.working, step.run.clock);
			if (step.scrap?.out) audio?.clatter(step.scrap.out.pieces);
		}
	};
}
