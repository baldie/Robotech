/**
 * Page wiring for the low Protoculture hum on foot while an Invid is noticing
 * you (#3468, #3721), off core's `RunStep.noticed` (`?noticedhum=off`, `view`
 * kill switch). The Cyclone's own engine is ./cycloneEngineAudio.wire.
 */
import { pickNoticedHum } from '../core/audio/cycloneHum';
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireCycloneHumAudio(deps: SoundWireDeps): SoundWire {
	const noticedHumOn = pickNoticedHum(deps.search);
	const hum = lazySound(
		() =>
			import('./cycloneHumAudio').then(({ createCycloneHumAudio }) =>
				createCycloneHumAudio(deps.engine)
			),
		'The noticed hum is unavailable:'
	);
	return {
		step({ step, run }) {
			// How far any live Invid is noticing the pilot on foot this step.
			if (run.tank) hum.current?.step(step.noticed ?? 0);
		},
		frame(ctx) {
			const { run, rules, paused } = ctx;
			if (!run.tank || !rules.drive) return;
			if (frameSoundEnded(ctx)) {
				hum.current?.stop();
				setDataset('cycloneHum', '');
				return;
			}
			const audio = hum.want();
			audio?.frame(paused ? null : noticedHumOn ? {} : { noticed: 0 });
			setDataset('cycloneHum', audio?.sounding ? 'noticed' : '');
		},
		reset() {
			hum.current?.stop();
			setDataset('cycloneHum', '');
		}
	};
}
