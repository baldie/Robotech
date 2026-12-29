/**
 * Page wiring for the Cyclone armour's own sounds on Earth (#3448, #3721):
 * steps, landings, blows and the boot skid (behind Options > Experimental >
 * Skid into armour, #3372). `?armoursfx=off` is its `view` kill switch.
 */
import {
	armourGround,
	armourSkidSurface,
	pickArmourSound,
	skidHeard,
	type ArmourGround
} from '../core/audio/armour';
import { bodyAt } from '../core/playerMode';
import { lazySound } from './lazySound';
import type { SoundStepCtx, SoundWire, SoundWireDeps } from './soundWire';

/** What the boots meet where the armour stands; hard until a town is there to ask. */
const groundHere = ({ run, layout }: SoundStepCtx): ArmourGround =>
	layout ? armourGround(layout, run.drive ?? bodyAt(run)) : 'hard';

export default function wireArmourAudio(deps: SoundWireDeps): SoundWire {
	if (!deps.onEarth || !pickArmourSound(deps.search)) return {};
	const armour = lazySound(
		() => import('./armourAudio').then(({ createArmourAudio }) => createArmourAudio(deps.engine)),
		'The armour sound is unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		step(ctx) {
			const { step, rules, layout } = ctx;
			// Metal soles with sparks on a street, dirt spray off the road; fades out as soon as it stops.
			if (rules.drive) {
				const drag = skidHeard(step.drive);
				if (drag && layout)
					armour.want()?.skid({ surface: armourSkidSurface(layout, drag.at), speed: drag.speed });
				else armour.current?.skid(null);
			}
			const event = step.armour;
			if (event?.footfall) armour.want()?.step(groundHere(ctx));
			if (event?.landed) armour.want()?.land(event.landed, groundHere(ctx));
			if (event?.hurt) armour.want()?.blow();
		},
		frame({ run, rules, paused, ended }) {
			if (!run.tank || !rules.drive) return;
			const audio = armour.want();
			audio?.warm();
			if (paused || ended !== null) audio?.skid(null);
		},
		reset() {
			armour.current?.stop();
		}
	};
}
