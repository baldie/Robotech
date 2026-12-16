// A hurt building's four damage stages, seen (#1632): light smoke from its top
// windows, then heavy smoke, then fire from a few seeded windows, then fire
// from every floor; and once it has come down, its rubble's heavy column,
// smoking long after its fires. Render only reads: it reacts to core/city/ruin's
// `stage`, `fall` and `settle` events and reads the pile's phase, on the fixed
// steps' clock. One cel smoke pool (core/smoke/stageSmoke), one draw call.
// `?ruinstages=off` (view) leaves it out: today's look.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import type { CityLayout } from '../../core/city/layout';
import {
	fireWindows,
	rubbleShape,
	topWindows,
	type DamageStage,
	type RubblePhase,
	type RuinEvent
} from '../../core/city/ruin';
import { claimFx } from '../../core/city/fxBudget';
import { createStageSmoke, STAGE_SMOKE } from '../../core/smoke/stageSmoke';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { createSmokeView } from '../smokeView';
import { noShadow } from '../shadowPolicy';
import type { CityLook } from './looks';
import { RUIN_SMOKE_LOOK } from './ruinView';

/** What the view reads of the run's buildings: its rubble's phase. */
export interface StageSource {
	phase(id: number, now: number): RubblePhase | null;
}

export interface RuinStageView {
	readonly meshes: readonly Mesh[];
	/** Every fixed step (#813): `dtMs` of game time, and what the ruins said this step. */
	step(dtMs: number, events: readonly RuinEvent[], ruins: StageSource): void;
	/** Every frame: the smoke moved on by the steps' clock, and drawn. */
	draw(): void;
	/** A new run: the city stands again, nothing smokes. */
	reset(): void;
}

export function createRuinStageView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{ lowPower }: { lowPower: boolean }
): RuinStageView {
	const smoke = createStageSmoke({ lowPower, rnd: seeded(1632) });
	claimFx('buildingStages', lowPower, 2 * smoke.capacity);
	const view = createSmokeView(scene, 'Building damage stages', smoke.capacity, {
		...RUIN_SMOKE_LOOK,
		key: look.key,
		haze: look.haze,
		hazeRange: look.hazeRange
	});
	noShadow([view.mesh], 'vfx');
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
	let seconds = 0;
	let drawn = 0;
	/** Piles still pouring their heavy column. */
	const piles = new Set<number>();
	const top = (id: number) => topWindows(layout, id, STAGE_SMOKE.top);

	function stage(id: number, s: DamageStage) {
		if (s === 'light') smoke.set('light', id, top(id), seconds);
		else if (s === 'medium') {
			smoke.set('light', id, [], seconds);
			smoke.set('heavy', id, top(id), seconds);
		} else {
			// The heavy stage burns from a few windows, the last leg from every floor.
			const n = s === 'heavy' ? STAGE_SMOKE.windows.heavy : STAGE_SMOKE.windows.lastLeg;
			smoke.set('heavy', id, top(id), seconds);
			smoke.set('fire', id, fireWindows(layout, id, n), seconds);
		}
	}

	return {
		meshes: [view.mesh],
		step(dtMs, events, ruins) {
			seconds += dtMs / 1000;
			for (const e of events) {
				if (e.kind === 'stage' && e.stage) stage(e.building, e.stage);
				else if (e.kind === 'fall') {
					smoke.stop(e.building);
					piles.delete(e.building);
				} else if (e.kind === 'settle') {
					smoke.set('heavy', e.building, rubbleShape(layout, e.building).fires, seconds);
					piles.add(e.building);
				}
			}
			for (const id of piles) {
				if (ruins.phase(id, seconds) !== 'quiet') continue;
				smoke.set('heavy', id, [], seconds);
				piles.delete(id);
			}
		},
		draw() {
			const dt = seconds - drawn;
			drawn = seconds;
			if (smoke.busy || view.drawn) {
				smoke.step(seconds, dt);
				view.frame(smoke.system, seconds, budget);
			}
		},
		reset() {
			smoke.reset();
			piles.clear();
			drawn = seconds;
			view.frame(smoke.system, seconds, budget);
		}
	};
}
