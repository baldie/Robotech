/**
 * Page wiring for the Cyclone's hum (#2904, #3721): Glass, plus the low
 * Protoculture hum on foot while an Invid is noticing you (#3468), off core's
 * `RunStep.noticed` (`?noticedhum=off`, `view` kill switch).
 */
import { engineHeard, pickNoticedHum } from '../core/audio/cycloneHum';
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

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
		step({ step, run }) {
			// Got on with its tank empty (#4095): it does not start.
			if (step.drive?.in?.dry) hum.current?.fail();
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
			const d = run.drive;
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
							...(noticedHumOn ? {} : { noticed: 0 })
						}
			);
			const now = audio?.sounding;
			setDataset('cycloneHum', now?.engine ? 'engine' : now?.noticed ? 'noticed' : '');
		},
		reset() {
			hum.current?.stop();
			setDataset('cycloneHum', '');
		}
	};
}
