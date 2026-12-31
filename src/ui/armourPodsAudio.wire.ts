/**
 * Page wiring for the Cyclone armour's panels opening for its missiles (#4088): David's
 * sound as a salvo is pressed, just before the first of it leaves. `?armoursalvo=off`
 * (render/city/armourSalvo), a `view` kill switch, leaves it out.
 */
import { pickArmourSalvo } from '../render/city/armourSalvo';
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export default function wireArmourPodsAudio(deps: SoundWireDeps): SoundWire {
	if (!deps.onEarth || !pickArmourSalvo(deps.search)) return {};
	const pods = lazySound(
		() =>
			import('./armourPodsAudio').then(({ createArmourPodsAudio }) =>
				createArmourPodsAudio(deps.engine)
			),
		'The armour panels sound is unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		step({ step }) {
			if (step.armour?.salvo) pods.want()?.open();
		},
		frame({ run, rules }) {
			if (run.tank && rules.drive) pods.want()?.warm();
		},
		reset() {
			pods.current?.stop();
		}
	};
}
