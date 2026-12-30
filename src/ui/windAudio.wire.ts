/**
 * Page wiring for the sandstorm's wind on Earth (#2899, #3464, #3721): fetched
 * the first time it is near enough to hear.
 */
import { lazySound } from './lazySound';
import { frameSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireWindAudio(deps: SoundWireDeps): SoundWire {
	const wind = lazySound(
		() => import('./windAudio').then(({ createWindAudio }) => createWindAudio(deps.engine)),
		'The wind could not load',
		{ warn: (message, error) => console.error(message, error) }
	);
	return {
		frame(ctx) {
			const { stormWind, frozen, paused } = ctx;
			if (stormWind === null) return;
			const level = frozen || paused || frameSoundEnded(ctx) ? 0 : stormWind;
			if (level > 0) wind.want();
			wind.current?.frame(level);
		}
	};
}
