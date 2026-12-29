/**
 * Page wiring for fire heard on Earth (#3452, #3721): Macross City's fires burn
 * silent. `?firesound=off` is its `view` kill switch.
 */
import { pickFireSound } from '../core/audio/fire';
import { lazySound } from './lazySound';
import { setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireFireAudio(deps: SoundWireDeps): SoundWire {
	const fireSoundOn = deps.onEarth && pickFireSound(deps.search);
	const fire = lazySound(
		() =>
			import('./fireAudio').then(({ createFireAudio }) =>
				createFireAudio(deps.engine, { lowPower: deps.lowPower() })
			),
		'The fire sound is unavailable:'
	);
	return {
		step({ step }) {
			fire.current?.step(step);
		},
		frame({ run, inCity, paused, ended, ear, layout, placements, ruins, carsDrawn }) {
			if (fireSoundOn && inCity) fire.want();
			const audio = fire.current;
			if (!audio) return;
			const heard = layout && inCity && ended === null && !paused;
			audio.frame(run, carsDrawn, heard ? { layout, placements, ruins } : null, ear);
			setDataset('fires', String(audio.playing));
		}
	};
}
