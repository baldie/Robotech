/**
 * Page wiring for the spare's garage door and Lunk's truck tailgate on Earth
 * (#3460, #3721): plays core's events, holding any that land before the module does.
 */
import type { Ear } from '../core/audio/intruder';
import type { TailgateEvent } from '../core/earth/truckStep';
import type { Vec3 } from '../core/math';
import { lazySound } from './lazySound';
import { frameSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireEarthDoorAudio(deps: SoundWireDeps): SoundWire {
	let garages: Vec3[] = [];
	let tailgates: TailgateEvent[] = [];
	let lastEar: Ear | null = null;
	const doors = lazySound(
		() =>
			import('./earthDoorAudio').then(({ createEarthDoorAudio }) =>
				createEarthDoorAudio(deps.engine)
			),
		'Earth garage and tailgate sounds are unavailable:',
		{
			onReady(audio) {
				audio.warm();
				for (const at of garages) audio.garage(at, lastEar);
				for (const gate of tailgates) audio.tailgate(gate, lastEar);
				garages = [];
				tailgates = [];
			}
		}
	);
	function silence() {
		garages = [];
		tailgates = [];
		doors.current?.stop();
	}
	return {
		step({ step, ear }) {
			if (!step.garageDoors && !step.tailgates) return;
			lastEar = ear;
			const audio = doors.want();
			for (const { at } of step.garageDoors ?? []) {
				if (audio) audio.garage(at, ear);
				else garages.push(at);
			}
			for (const gate of step.tailgates ?? []) {
				if (audio) audio.tailgate(gate, ear);
				else tailgates.push(gate);
			}
		},
		frame(ctx) {
			const { run, rules, ear } = ctx;
			lastEar = ear;
			// Victory, the credits and End run cut a door still ringing, as the loops (#3791).
			if (frameSoundEnded(ctx)) {
				silence();
				return;
			}
			if (run.tank && rules.drive && (rules.garages || rules.trucks)) doors.want()?.warm();
			doors.current?.frame(ear);
		},
		reset: silence
	};
}
