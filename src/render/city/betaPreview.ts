// The Beta Fighter in blue, red and green, for "Model preview" and the check sheet
// (#3252, ./modelPreviews): parked, up with its wheels folding away and down again, as the
// Alpha does (#4336). In the Earth town its matching Alpha Fighter goes with it, for size.
import type { PreviewLoad } from './modelPreviews';
import alphaPreview, { ACTS, engines, height, type AlphaAct } from './alphaPreview';
import { betaGear, gearAt } from './fighterGear';
import { createBetaModel, loadBeta, type BetaPaint } from './betaModel';

/** Where its Alpha stands from it, m: ahead of its wing, on open grass (the Beta's wingtips just clear the walls behind). */
export const ALPHA_BESIDE = { ahead: -11, right: 9 } as const;

export default (paint: BetaPaint): PreviewLoad =>
	async (scene) => {
		const file = await loadBeta(scene, paint);
		return {
			acts: ACTS,
			poses: [
				['Parked', 'parked', 0.5],
				['Engines lit', 'burn', 0.5],
				['Wheels folding', 'takeoff', 0.35],
				['In flight', 'fly', 0.5]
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
						const up = height(act as AlphaAct, k);
						betaGear(model, gearAt(up));
						return { ahead: 0, turned: 0, up };
					},
					dispose: () => model.dispose()
				};
			},
			dispose: () => file.dispose()
		};
	};
