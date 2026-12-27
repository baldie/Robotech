// The Alpha Fighter, parked, in each of its three paints, for "Model preview" and the
// check sheet (#3251, ./modelPreviews). All that moves is the light in its engines.
import type { PreviewLoad } from './modelPreviews';
import { createAlphaModel, loadAlpha, type AlphaPaint } from './alphaModel';

/** Seconds each. */
export const ACTS = { parked: 6, start: 2.5, burn: 5, stop: 2 } as const;
export type AlphaAct = keyof typeof ACTS;

/** How bright its engines are, 0 to 1, `k` of the way through `act`: a catch as they light, then a slight waver. */
export function engines(act: AlphaAct, k: number): number {
	const steady = 0.9 + 0.1 * Math.cos(k * ACTS.burn * Math.PI * 4);
	if (act === 'start') return k * k * (1 - 0.35 * Math.max(0, Math.sin(k * Math.PI * 6)) * (1 - k));
	if (act === 'burn') return steady;
	return act === 'stop' ? (1 - k) ** 2 : 0;
}

export default (paint: AlphaPaint): PreviewLoad =>
	async (scene) => {
		const file = await loadAlpha(scene, paint);
		return {
			acts: ACTS,
			poses: [
				['Parked', 'parked', 0.5],
				['Engines lit', 'burn', 0.5]
			],
			make() {
				const model = createAlphaModel(scene, file, paint);
				return {
					root: model.root,
					meshes: model.meshes,
					pose(act, k) {
						model.glow('engines', engines(act as AlphaAct, k));
						return { ahead: 0, turned: 0 };
					},
					dispose: () => model.dispose()
				};
			},
			dispose: () => file.dispose()
		};
	};
