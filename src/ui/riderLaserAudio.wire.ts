/**
 * Page wiring for the rider's gun shots on Earth (#3708, verdict A on #3369;
 * upgrade levels #3469): plays David's `one_blast` (#4275) at level 0 on foot and
 * in the saddle, his `rider_laser` at level 0 in Cyclone armour, and his heavier upgrade recordings
 * (`earth_shot_level_1..3`, `earth_armour_shot_level_1..3`) once bought from
 * Lunk's truck (#3439). Falls back to `shieldSound.blaster()` only before
 * decode finishes. Off Earth (Macross City and space), loads nothing and never
 * fires.
 */
import { ONE_BLAST_CLIP, riderLaserClipFor, type EarthShotWeapon } from '../core/audio/riderLaser';
import { truckLevel } from '../core/earth/trucks';
import { lazySound } from './lazySound';
import type { RiderLaserAudio } from './riderLaserAudio';
import type { SoundWire, SoundWireDeps } from './soundWire';

export interface RiderLaserWire extends SoundWire {
	/** Plays David's recording on Earth for `weapon` at `level` (0..3); returns false off Earth or before decode finishes. */
	fire(weapon?: EarthShotWeapon, level?: number): boolean;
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
	let blasterLevel = 0;
	let armourLevel = 0;
	const warmOwned = (audio: RiderLaserAudio) => {
		audio.warm();
		audio.warm(ONE_BLAST_CLIP.name);
		if (blasterLevel > 0) audio.warm(riderLaserClipFor('blaster', blasterLevel));
		if (armourLevel > 0) audio.warm(riderLaserClipFor('armour', armourLevel));
	};
	const laser = lazySound(
		() =>
			import('./riderLaserAudio').then(({ createRiderLaserAudio }) =>
				createRiderLaserAudio(deps.engine)
			),
		'Earth rider gun sound is unavailable:',
		{ onReady: warmOwned }
	);
	const stop = () => laser.current?.stop();
	return {
		fire: (weapon, level) => laser.want()?.fire(weapon, level) ?? false,
		frame({ run, rules }) {
			if (!rules.blaster) return;
			blasterLevel = truckLevel(run?.trucks, 'blaster');
			armourLevel = truckLevel(run?.trucks, 'gun');
			const audio = laser.want();
			if (audio) warmOwned(audio);
		},
		stop,
		reset() {
			blasterLevel = 0;
			armourLevel = 0;
			stop();
		}
	};
}
