/**
 * Page wiring for the Cyclone's tyres, brakes, mount and landings on Earth
 * (#3450, #3721). `?cyclonesound=off` is its `view` kill switch.
 */
import { pickCycloneSound } from '../core/audio/cycloneRide';
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireCycloneRideAudio(deps: SoundWireDeps): SoundWire {
	const cycloneSoundOn = pickCycloneSound(deps.search);
	const ride = lazySound(
		() =>
			import('./cycloneRideAudio').then(({ createCycloneRideAudio }) =>
				createCycloneRideAudio(deps.engine)
			),
		'The Cyclone ride sounds are unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		step({ step, rules, stepMs, layout }) {
			if (!cycloneSoundOn || !step.drive || !rules.drive) return;
			if (!step.drive.bike && !step.drive.in?.bike) return;
			const pick = Math.round(step.run.clock / stepMs);
			const { drive: ridden, foot: rider } = step.run;
			ride.want()?.step(step.drive, layout, ridden ?? rider?.position, pick);
		},
		frame(ctx) {
			const { run, rules, paused, layout } = ctx;
			if (run.tank && rules.drive) {
				if (!cycloneSoundOn) return;
				if (frameSoundEnded(ctx)) {
					ride.current?.frame(null, null);
					setDataset('cycloneRide', '');
					return;
				}
				const audio = ride.want();
				audio?.frame(paused ? null : run.drive, layout);
				setDataset('cycloneRide', audio?.rolling ?? '');
			} else if (ride.current?.rolling) {
				ride.current.frame(null, null);
				setDataset('cycloneRide', '');
			}
		},
		reset() {
			ride.current?.frame(null, null);
			setDataset('cycloneRide', '');
		}
	};
}
