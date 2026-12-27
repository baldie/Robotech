// The Beta Fighter, parked, in blue, red and green, for "Model preview" and the check
// sheet (#3252, ./modelPreviews). All that moves is the light in its engines; in the
// Earth town it stands beside its matching Alpha Fighter for size.
import type { PreviewLoad } from './modelPreviews';
import alphaPreview, { ACTS, engines, type AlphaAct } from './alphaPreview';
import { createBetaModel, loadBeta, type BetaPaint } from './betaModel';

/** Where its Alpha stands from it, m: ahead of its wing, on the grass, where no town has put a building (its wingtips just clear the walls behind). */
export const ALPHA_BESIDE = { ahead: -11, right: 9 } as const;

export default (paint: BetaPaint): PreviewLoad =>
	async (scene) => {
		const file = await loadBeta(scene, paint);
		return {
			acts: ACTS,
			poses: [
				['Parked', 'parked', 0.5],
				['Engines lit', 'burn', 0.5]
			],
			ahead: 24,
			beside: { preview: alphaPreview(paint), ...ALPHA_BESIDE },
			make() {
				const model = createBetaModel(scene, file, paint);
				return {
					root: model.root,
					meshes: model.meshes,
					pose(act, k) {
						model.glow(`engines${paint}`, engines(act as AlphaAct, k));
						return { ahead: 0, turned: 0 };
					},
					dispose: () => model.dispose()
				};
			},
			dispose: () => file.dispose()
		};
	};
