/**
 * Page wiring for the Earth town's bushes and rocks (#3466, #3721): what the
 * player pushes through and runs into, and their shots on stone (in place of the
 * concrete's, core/audio/shotLand). Fetched with the town; Macross City and space
 * have none, so never fetch it.
 */
import { pickImpactSound } from '../core/audio/city';
import { NATURE_IDLE, rockShots, stepNature } from '../core/audio/nature';
import { tramChimePan } from '../core/audio/tram';
import type { Placement } from '../core/city/dressing';
import { lazySound } from './lazySound';
import { frameSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireNatureAudio(deps: SoundWireDeps): SoundWire {
	if (!deps.onEarth) return {};
	const shots = pickImpactSound(deps.search);
	const nature = lazySound(
		() =>
			import('./natureAudio').then(({ createNatureAudio }) =>
				createNatureAudio(deps.engine, { lowPower: deps.lowPower() })
			),
		'The bushes and rocks are unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	/** What the page draws, as of the last frame; null while there is nothing to hear. */
	let drawn: readonly Placement[] | null = null;
	let state = NATURE_IDLE;
	return {
		step({ step, rules, stepMs, ear }) {
			if (!drawn) return;
			const next = stepNature(state, step, drawn, rules, stepMs);
			state = next.state;
			const landed = shots ? rockShots(step, drawn) : [];
			for (const hit of [...landed, ...next.hits]) {
				const { at } = hit;
				const off = ear ? Math.hypot(at.x - ear.eye.x, at.y - ear.eye.y, at.z - ear.eye.z) : 0;
				nature.current?.hit(hit, off, tramChimePan(at, ear));
			}
		},
		frame(ctx) {
			const live = ctx.inCity && ctx.placements.length > 0 && !frameSoundEnded(ctx);
			drawn = live ? ctx.placements : null;
			if (!live) state = NATURE_IDLE;
			else nature.want()?.warm();
		},
		reset() {
			state = NATURE_IDLE;
			nature.current?.stop();
		}
	};
}
