/**
 * Page wiring for deep sand at the edge of the Earth map (#3463, #3721): the
 * Cyclone's wheels churning, and boots (the pilot's, another player's or the
 * armour's) sinking in. Fetched as the storm's wind is first heard, ahead of
 * the sand; Macross City and space have no storm, so never fetch it.
 */
import { DEEP_SAND, deepSandStepAt, deepSandWheelsVoice } from '../core/audio/deepSand';
import { LANDING_FULL } from '../core/audio/steps';
import { groundSurface } from '../core/city/surface';
import { ARMOUR_FELT } from '../render/armour.wire';
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export default function wireDeepSandAudio(deps: SoundWireDeps): SoundWire {
	const sand = lazySound(
		() =>
			import('./deepSandAudio').then(({ createDeepSandAudio }) => createDeepSandAudio(deps.engine)),
		'The deep sand audio is unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		// The armour's feet, over its own footfall.
		step({ step, run, rules, layout }) {
			const { footfall, landed } = step.armour ?? {};
			const d = run.drive;
			if ((!footfall && !landed) || !d || !layout || !rules.storm) return;
			if (!deepSandStepAt(rules.storm.bogAt(d.x, d.z), groundSurface(layout, d))) return;
			const audio = sand.want();
			const weight = DEEP_SAND.step.armourWeight;
			if (footfall) audio?.step(undefined, undefined, weight);
			if (landed)
				audio?.step(Math.min(1, landed / ARMOUR_FELT.landFull) * LANDING_FULL, undefined, weight);
		},
		// The pilot's, in place of the floor's own once loaded.
		footstep({ at, surface, rules, landed, from }) {
			if (!deepSandStepAt(rules.storm?.bogAt(at.x, at.z) ?? 0, surface)) return false;
			const audio = sand.want();
			audio?.step(landed, from);
			return audio !== null;
		},
		frame({ run, rules, frozen, paused, ended, stormWind }) {
			const live = !frozen && !paused && ended === null;
			const { storm, drive } = rules;
			if (live && storm && (stormWind ?? 0) > 0) sand.want();
			const d = live ? run.drive : null;
			const wheels =
				d && storm && drive
					? deepSandWheelsVoice(d, storm.bogAt(d.x, d.z), drive.tuning.classes[d.cls].top)
					: null;
			if (wheels) sand.want();
			sand.current?.frame(wheels);
		},
		reset() {
			sand.current?.frame(null);
		}
	};
}
