// The Alpha Fighter in each of its three paints, for "Model preview" and the check sheet
// (#3251, ./modelPreviews): parked, then straight up with its wheels folding away, and
// down on them again (#4336).
import { smoothstep } from '../../core/math';
import type { PreviewLoad } from './modelPreviews';
import { alphaGear, gearAt } from './fighterGear';
import { createAlphaModel, loadAlpha, type AlphaPaint } from './alphaModel';

/** Seconds each. */
export const ACTS = {
	parked: 6,
	start: 2.5,
	burn: 3,
	takeoff: 4,
	fly: 4,
	land: 5,
	stop: 2
} as const;
export type AlphaAct = keyof typeof ACTS;

/** How bright its engines are, 0 to 1, `k` of the way through `act`: a catch as they light, then a slight waver. */
export function engines(act: AlphaAct, k: number): number {
	const steady = 0.9 + 0.1 * Math.cos(k * ACTS[act] * Math.PI * 4);
	if (act === 'start') return k * k * (1 - 0.35 * Math.max(0, Math.sin(k * Math.PI * 6)) * (1 - k));
	if (act === 'parked') return 0;
	return act === 'stop' ? (1 - k) ** 2 : steady;
}

/** How high it hovers, m: over the town's roofs, still near enough to see under it. */
export const HOVER = 12;
/** How high it is, m, `k` of the way through `act`. */
export function height(act: AlphaAct, k: number): number {
	if (act === 'fly') return HOVER;
	const up = act === 'takeoff' ? k : act === 'land' ? 1 - k : 0;
	return HOVER * smoothstep(0, 1, up);
}

export default (paint: AlphaPaint): PreviewLoad =>
	async (scene) => {
		const file = await loadAlpha(scene, paint);
		return {
			acts: ACTS,
			poses: [
				['Parked', 'parked', 0.5],
				['Engines lit', 'burn', 0.5],
				['Wheels folding', 'takeoff', 0.35],
				['In flight', 'fly', 0.5]
			],
			make() {
				const model = createAlphaModel(scene, file, paint);
				return {
					root: model.root,
					meshes: model.meshes,
					pose(act, k) {
						model.glow('engines', engines(act as AlphaAct, k));
						const up = height(act as AlphaAct, k);
						alphaGear(model, gearAt(up));
						return { ahead: 0, turned: 0, up };
					},
					dispose: () => model.dispose()
				};
			},
			dispose: () => file.dispose()
		};
	};
