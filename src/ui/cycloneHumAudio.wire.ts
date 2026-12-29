/**
 * Page wiring for the Cyclone's hum (#2904, #3721): Glass, plus the noticed hum
 * on foot (`?noticedhum=off`, `view` kill switch).
 */
import { engineHeard, noticing, pickNoticedHum } from '../core/audio/cycloneHum';
import { lazySound } from './lazySound';
import { setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireCycloneHumAudio(deps: SoundWireDeps): SoundWire {
	const noticedHumOn = pickNoticedHum(deps.search);
	const hum = lazySound(
		() =>
			import('./cycloneHumAudio').then(({ createCycloneHumAudio }) =>
				createCycloneHumAudio(deps.engine)
			),
		'The Cyclone hum is unavailable:'
	);
	return {
		step({ step }) {
			if (step.cells?.refused) hum.current?.fail();
		},
		frame({ run, rules, paused, ended }) {
			if (!run.tank || !rules.drive) return;
			const audio = hum.want();
			const d = ended === null ? run.drive : null;
			audio?.frame(
				paused
					? null
					: {
							engine: engineHeard(
								d,
								!!d && rules.drive.code.engineOn(d),
								rules.drive.tuning.classes.cyclone.top,
								// Labouring in the soft sand (#3445).
								d ? (rules.storm?.bogAt(d.x, d.z) ?? 0) : 0
							),
							noticed: noticedHumOn && !d && ended === null ? noticing(run.scouts) : 0
						}
			);
			const now = audio?.sounding;
			setDataset('cycloneHum', now?.engine ? 'engine' : now?.noticed ? 'noticed' : '');
		}
	};
}
