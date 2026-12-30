/**
 * Page wiring for David's Earth Invid weapon shots and charge-up warnings
 * (#3747, #3721): loaded only on Earth, so Macross City and space never fetch
 * or play either clip.
 */
import type { Ear } from '../core/audio/intruder';
import type { InvidWeaponEvent } from '../core/earth/invidWeaponEvents';
import { lazySound } from './lazySound';
import { frameSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireInvidWeaponAudio(deps: SoundWireDeps): SoundWire {
	if (!deps.onEarth) return {};
	let queued: InvidWeaponEvent[] = [];
	let lastEar: Ear | null = null;
	const weapons = lazySound(
		() =>
			import('./invidWeaponAudio').then(({ createInvidWeaponAudio }) =>
				createInvidWeaponAudio(deps.engine, { lowPower: deps.lowPower() })
			),
		'Earth Invid weapon sounds are unavailable:',
		{
			onReady(audio) {
				audio.warm();
				if (queued.length) {
					audio.step(queued, lastEar);
					queued = [];
				}
			}
		}
	);
	function silence() {
		queued = [];
		weapons.current?.stop();
	}
	return {
		step({ step, ear }) {
			if (!step.invidWeapons?.length) return;
			lastEar = ear;
			const audio = weapons.want();
			if (audio) audio.step(step.invidWeapons, ear);
			else queued.push(...step.invidWeapons);
		},
		frame(ctx) {
			const { run, rules, paused, ear } = ctx;
			lastEar = ear;
			if (frameSoundEnded(ctx) || paused) {
				silence();
				return;
			}
			const s = rules.scouts;
			if (s && (s.soldiers || s.troopers || s.enforcers || s.royals)) weapons.want()?.warm();
			weapons.current?.frame(run.scouts ?? [], ear);
		},
		reset: silence
	};
}
