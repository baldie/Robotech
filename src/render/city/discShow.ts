// An armed Invid firing its discs in "Model preview" (#3296): the same core steps a fight
// would take (core/earth/invidDiscs), run from the start of its firing move to the moment
// it is held at, so a held moment and a played one are the same. For looking at only: the
// discs stop at the ground, and nothing else is there to them.
import type { Scene } from '@babylonjs/core/scene';
import {
	discGun,
	DISCS,
	discsFrom,
	stepDiscGun,
	stepDiscs,
	swell,
	type Disc,
	type DiscGun
} from '../../core/earth/invidDiscs';
import { STEP_MS } from '../../core/loop';
import type { Vec3 } from '../../core/math';
import { isLowPower } from '../devices/phone';
import { createDiscView, type Ball, type DiscView } from './discView';

/** One Invid's gun in the show. */
export interface ShownGun {
	/** Ms since it was pulled, now; below 0, not yet. */
	now(): number;
	/** Its barrels as it is posed now; and as it was `ms` after it was pulled. */
	barrels(): Vec3[];
	barrelsAt(ms: number): Vec3[];
	/** What it fires at. */
	target(): Vec3;
}
export interface DiscShow {
	readonly view: DiscView;
	/** Adds a gun; call what it gives to take it away. */
	add(gun: ShownGun): () => void;
	dispose(): void;
}

const ground = (from: Vec3, to: Vec3): Vec3 | null => {
	if (to.y > 0 || from.y <= 0) return null;
	const k = from.y / (from.y - to.y);
	return { x: from.x + (to.x - from.x) * k, y: 0, z: from.z + (to.z - from.z) * k };
};
/** The longest any of it lasts: the last disc at its reach. */
const OVER = DISCS.warnMs + DISCS.pairs * DISCS.gapMs + (DISCS.reach / DISCS.speed) * 1000;

export function createDiscShow(scene: Scene, lowPower = isLowPower()): DiscShow {
	const view = createDiscView(scene, { lowPower });
	const guns = new Map<
		ShownGun,
		{ steps: number; gun: DiscGun; discs: readonly Disc[]; ms: number }
	>();
	const fresh = () => ({ steps: 0, gun: discGun(), discs: [], ms: -1 });
	// Once they are posed and placed for this picture, and before it is drawn.
	const watch = scene.onBeforeRenderObservable.add(() => {
		const balls: Ball[] = [];
		const discs: Disc[] = [];
		for (const [shown, was] of guns) {
			const ms = shown.now();
			// Before it, long after it, or gone back to an earlier moment: from the start.
			let state = ms < was.ms || ms < 0 || ms > OVER ? fresh() : was;
			const steps = ms < 0 || ms > OVER ? 0 : Math.floor(ms / STEP_MS + 1e-6);
			while (state.steps < steps) {
				const n = state.steps + 1;
				const air = stepDiscs(state.discs, ground, STEP_MS).discs;
				const { gun, pairs } = stepDiscGun(state.gun, { pull: n === 1, up: true }, STEP_MS);
				const off = pairs ? discsFrom(`${n}`, shown.barrelsAt(n * STEP_MS), shown.target()) : [];
				state = { ...state, steps: n, gun, discs: [...air, ...off] };
			}
			guns.set(shown, { ...state, ms });
			const k = swell(state.gun);
			if (k > 0) balls.push(...shown.barrels().map((at) => ({ at, swell: k })));
			discs.push(...state.discs);
		}
		view.frame(balls, discs);
	});
	return {
		view,
		add(gun) {
			guns.set(gun, fresh());
			return () => void guns.delete(gun);
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(watch);
			view.dispose();
		}
	};
}
