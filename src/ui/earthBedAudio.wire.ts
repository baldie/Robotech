/**
 * Page wiring for the Earth biome's background sound (#3689, #3368 A, #3721):
 * loaded only on Earth, in place of Macross City's street bed. `?ambience=off`
 * silences it and `?ambience=<dB>` trims it, matching space's ambience switch.
 */
import { pickAmbienceLevel } from '../core/audio/ambience';
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export default function wireEarthBedAudio(deps: SoundWireDeps): SoundWire {
	if (!deps.onEarth) return {};
	const level = pickAmbienceLevel(deps.search);
	if (level === null) return {};
	const bed = lazySound(
		() =>
			import('./earthBedAudio').then(({ createEarthBedAudio }) =>
				createEarthBedAudio(deps.engine, { level })
			),
		'The Earth background sound could not load',
		{ warn: (message, error) => console.error(message, error) }
	);
	return {
		frame({ inCity, paused, ended, stormWind }) {
			const active = inCity && !paused && ended === null;
			if (active) bed.want();
			bed.current?.frame(active, stormWind ?? 0);
		},
		reset() {
			bed.current?.frame(false, 0);
		}
	};
}
