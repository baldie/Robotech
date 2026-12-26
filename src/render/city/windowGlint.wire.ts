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
import { dollNew, dollOpen, roofDollsOut, type Run, type RunRules } from '../../core/run';
import type { Pickup } from '../../core/city/protoculture';
import { DOLLS, dollScale } from '../../core/economy/dolls';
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

/** A rooftop doll's glint over its feet (m): about the doll's middle, a worth-4 doll's height (#1822). */
const ROOF_GLINT_UP = 0.95 * 1.5;
/** No rooftop glint nearer the eye than this (m): the doll itself is seen. */
const ROOF_GLINT_NEAR = 14;
/** Rooftop dolls drawn from the Veritech within this (m): their glints carry further. */
const ROOF_DOLLS_DRAWN = 160;

export function wireWindowGlint(deps: WindowGlintWireDeps) {
	const { scene, run, rules, city } = deps;
	/**
	 * The glints this frame (#1483, #1822): the window dolls' (core `glintsNow`),
	 * the rooftop dolls out (core `roofDollsOut`), and each indoor doll the last
	 * wave brought (core `dollNew`) where it is placed. A worth-4 doll's glint is
	 * half again as big, its doll's height (core/economy/dolls `dollScale`).
	 * Nearest first, as the view's slots allow.
	 */
	function dollGlints(windows: readonly Vec3[], eye: Vec3): (Vec3 & { scale?: number })[] {
		const r = run();
		const rr = rules();
		if (!r.dolls) return [...windows];
		const big = DOLLS.highScale;
		const out: (Vec3 & { scale?: number })[] = windows.map((g) => ({ ...g, scale: big }));
		for (const d of roofDollsOut(r, rr)) {
			// Close by, the doll is in plain view: its glint would only blind the eye.
			if (Math.hypot(d.x - eye.x, d.y - eye.y, d.z - eye.z) < ROOF_GLINT_NEAR) continue;
			out.push({ x: d.x, y: d.y + ROOF_GLINT_UP, z: d.z, scale: big });
		}
		const found = city()?.foot?.protoculture;
		if (found && r.dolls.fresh.length)
			for (const tag of r.dolls.fresh) {
				if (!tag.endsWith('.i')) continue;
				for (const p of found.known(Number(tag.split('.')[0])) ?? [])
					if (p.kind !== 'roof' && dollNew(r, rr, p) && !r.collected?.includes(p.id))
						out.push({ x: p.x, y: p.y + 0.95, z: p.z, scale: dollScale(p.id, true) });
			}
		// The rooftop dolls out, for a headless check and the shot (#1822).
		const roofs = roofDollsOut(r, rr)
			.map((d) => d.id)
			.join(' ');
		if (document.body.dataset['roofDolls'] !== roofs) document.body.dataset['roofDolls'] = roofs;
		const d = (g: Vec3) => Math.hypot(g.x - eye.x, g.y - eye.y, g.z - eye.z);
		return out.sort((a, b) => d(a) - d(b));
	}
	/** The rooftop dolls to draw on their roofs while in the Veritech (#1822); on foot the stage draws them. */
	function roofDollsDrawn(eye: Vec3): Pickup[] {
		const r = run();
		if (!r.dolls || r.foot) return [];
		const d = (p: Vec3) => Math.hypot(p.x - eye.x, p.z - eye.z);
		return roofDollsOut(r, rules())
			.filter((p) => d(p) <= ROOF_DOLLS_DRAWN)
			.sort((a, b) => d(a) - d(b))
			.map((p) => ({ ...p, kind: 'roof' as const, floor: -1 }));
	}
	let windowGlintView: WindowGlintView | null = null;
	let windowGlintAsked: Promise<void> | null = null;
	const askGlint = () =>
		(windowGlintAsked ??= import('./windowGlintView')
			.then((m) => {
				// With the Endless economy (#1822) a doll's size shows its worth: asked as each is placed.
				windowGlintView = m.createWindowGlintView(scene, undefined, (p) =>
					rules().economy ? dollScale(p.id, true) : 1
				);
			})
			.catch((error: unknown) => console.error('The window glint could not load', error)));
	/**
	 * Window dolls (#1483), each frame from the eye that draws: the glints core
	 * says show (`glintsNow`), the dolls in their rooms while in the Veritech,
	 * and the one in Battloid's fist once the hand has closed on it.
	 */
	function windowGlintFrame(drawn: { eye: Vec3; target: Vec3 }, dtMs: number, inCity: boolean) {
		// Placed ahead of need (#1619): a slice a frame from the city's start, never all
		// at once in the first frame that asks; nothing drawn until they are.
		const placed =
			city()?.foot?.protoculture?.warmWindows(
				isLowPower() ? WINDOW_WARM_MS.lowPower : WINDOW_WARM_MS.desktop
			) ?? true;
		const windows = inCity && placed ? rules().reach?.windows : undefined;
		// The Endless economy's dolls glint too (#1822): rooftop ones, and each new one as it comes.
		const dolly = inCity && !!run().dolls;
		if (!windows && !dolly) {
			windowGlintView?.frame([], [], null, 0, new Vector3(), new Vector3(), new Vector3(), 0);
			return;
		}
		if (!windowGlintView) {
			void askGlint();
			return;
		}
		const glints = dollGlints(windows ? glintsNow(run(), rules(), dollOpen(run())) : [], drawn.eye);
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
			[
				...(windows ? dollsShown(run(), rules(), dollOpen(run())) : []),
				...roofDollsDrawn(drawn.eye)
			],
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
	}
	return {
		frame: windowGlintFrame,
		/** The glint's view and the dolls', now, not the first frame that shows one: a join waits for them (#3221). */
		ask: () => askGlint().then(() => windowGlintView?.warm())
	};
}
