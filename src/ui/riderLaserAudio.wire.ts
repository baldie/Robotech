/**
 * Page wiring for the rider's gun shot on Earth (#3708, verdict A on #3369):
 * plays David's `rider_laser` recording on foot, in the saddle and in Cyclone
 * armour, falling back to `shieldSound.blaster()` only before decode finishes.
 * Off Earth (Macross City and space), loads nothing and never fires.
 */
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export interface RiderLaserWire extends SoundWire {
	/** Plays David's recording on Earth; returns false off Earth or before decode finishes. */
	fire(): boolean;
	/** Cuts ringing shots short: a new run, or Earth's ending falling silent (#3411). */
	stop(): void;
}

export function wireRiderLaserAudio(deps: SoundWireDeps): RiderLaserWire {
	if (!deps.onEarth) {
		return {
			fire: () => false,
			stop() {}
		};
	}
	const laser = lazySound(
		() =>
			import('./riderLaserAudio').then(({ createRiderLaserAudio }) =>
				createRiderLaserAudio(deps.engine)
			),
		'Earth rider gun sound is unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	const stop = () => laser.current?.stop();
	return {
		fire: () => laser.want()?.fire() ?? false,
		frame({ rules }) {
			if (rules.blaster) laser.want()?.warm();
		},
		stop,
		reset: stop
	};
}
