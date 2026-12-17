/**
 * Window dolls' page wiring (#1483, #1619; moved out of main.ts, #1812): each
 * frame from the eye that draws, the glints core says show (`glintsNow`), the
 * dolls in their rooms while in the Veritech, and the one in Battloid's fist
 * once the hand has closed on it. Render only reads the run and its rules.
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { WINDOW_WARM_MS } from '../../core/city/windowDolls';
import { dollsShown, glintsNow } from '../../core/guardian/windowCut';
import type { Vec3 } from '../../core/math';
import type { Run, RunRules } from '../../core/run';
import { isLowPower } from '../devices/phone';
import type { CityBiome } from './biome';
import type { WindowGlintView } from './windowGlintView';

export interface WindowGlintWireDeps {
	readonly scene: Scene;
	readonly run: () => Run;
	readonly rules: () => RunRules;
	/** The city the run is in now: the arrival's, else the page's. */
	readonly city: () => CityBiome | null | undefined;
	/** Where Battloid's left fist is while it reaches in (#701), else null. */
	readonly fist: () => Vec3 | null;
	/** Radians a pixel spans, down the middle of the screen. */
	readonly pixelAngle: () => number;
}

export function wireWindowGlint(deps: WindowGlintWireDeps) {
	const { scene, run, rules, city } = deps;
	let windowGlintView: WindowGlintView | null = null;
	let windowGlintAsked = false;
	/**
	 * Window dolls (#1483), each frame from the eye that draws: the glints core
	 * says show (`glintsNow`), the dolls in their rooms while in the Veritech,
	 * and the one in Battloid's fist once the hand has closed on it.
	 */
	return function windowGlintFrame(
		drawn: { eye: Vec3; target: Vec3 },
		dtMs: number,
		inCity: boolean
	) {
		// Placed ahead of need (#1619): a slice a frame from the city's start, never all
		// at once in the first frame that asks; nothing drawn until they are.
		const placed =
			city()?.foot?.protoculture?.warmWindows(
				isLowPower() ? WINDOW_WARM_MS.lowPower : WINDOW_WARM_MS.desktop
			) ?? true;
		const windows = inCity && placed ? rules().reach?.windows : undefined;
		if (!windows) {
			windowGlintView?.frame([], [], null, 0, new Vector3(), new Vector3(), new Vector3(), 0);
			return;
		}
		if (!windowGlintView) {
			if (!windowGlintAsked) {
				windowGlintAsked = true;
				void import('./windowGlintView')
					.then((m) => (windowGlintView = m.createWindowGlintView(scene)))
					.catch((error: unknown) => console.error('The window glint could not load', error));
			}
			return;
		}
		const glints = glintsNow(run(), rules());
		const reach = run().mode?.reach;
		// Grabbed: the doll comes from its spot, out through the broken pane, to the fist over the pull.
		let held: Vec3 | null = null;
		const fist = reach?.got && reach.target.window ? deps.fist() : null;
		const tuning = rules().guardian?.tuning.reach;
		if (reach && fist && tuning) {
			const from = city()
				?.foot?.protoculture?.windows()
				.find((d) => d.id === reach.target.id);
			const k = Math.min(
				1,
				Math.max(0, (reach.ms - tuning.extendMs - tuning.gripMs) / (tuning.pullMs * 0.5))
			);
			held = from
				? {
						x: from.x + (fist.x - from.x) * k,
						y: from.y + 0.9 + (fist.y - from.y - 0.9) * k,
						z: from.z + (fist.z - from.z) * k
					}
				: fist;
		}
		const eye = new Vector3(drawn.eye.x, drawn.eye.y, drawn.eye.z);
		const forward = new Vector3(
			drawn.target.x - drawn.eye.x,
			drawn.target.y - drawn.eye.y,
			drawn.target.z - drawn.eye.z
		).normalize();
		const right = Vector3.Cross(Vector3.Up(), forward).normalize();
		const up = Vector3.Cross(forward, right).normalize();
		windowGlintView.frame(
			glints,
			dollsShown(run(), rules()),
			held,
			dtMs,
			eye,
			right,
			up,
			deps.pixelAngle()
		);
		// How many glint now, for a headless check and the shot.
		const said = String(glints.length);
		if (document.body.dataset['windowGlints'] !== said)
			document.body.dataset['windowGlints'] = said;
	};
}
