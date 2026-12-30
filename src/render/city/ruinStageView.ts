// A hurt building's four damage stages, seen (#1632): light smoke from its top
// windows, then heavy smoke, then fire from a few seeded windows, then fire
// from every floor; and once it has come down, its rubble's heavy column,
// smoking long after its fires. At the last leg (#1710), soot smeared up the
// wall over its first few burning windows, in the wreck scorch's style, gone
// when it falls. Its flames come out of real windows (core/city/burnWindows).
// Render only reads: it reacts to core/city/ruin's
// `stage`, `fall` and `settle` events, on the fixed steps' clock, and reads the
// pile's phase and whatever the run's record has that no event told (#3986). One cel smoke pool (core/smoke/stageSmoke), one draw call.
// `?ruinstages=off` (view) leaves it out: today's look.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import type { CityLayout } from '../../core/city/layout';
import { burnWindows, fireWindows, smokeWindows } from '../../core/city/burnWindows';
import {
	DAMAGE_STAGES,
	rubbleShape,
	type DamageStage,
	type RubblePhase,
	type RuinEvent,
	type RuinState
} from '../../core/city/ruin';
import { claimFx } from '../../core/city/fxBudget';
import {
	sootPerBuilding,
	sootStreak,
	sootStreakCap,
	sootWindows,
	SOOT_STREAKS
} from '../../core/city/sootStreaks';
import {
	clearWreckScorch,
	createWreckScorchPool,
	dropWreckScorch,
	placeWreckScorch,
	type WreckScorch
} from '../../core/combat/wreckScorch';
import { createStageSmoke, STAGE_SMOKE } from '../../core/smoke/stageSmoke';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { createSmokeView } from '../smokeView';
import { noShadow } from '../shadowPolicy';
import type { CityLook } from './looks';
import { RuinNews, type Missed } from './ruinNews';
import { RUIN_SMOKE_LOOK } from './ruinView';
import { createWreckScorchView, WRECK_SCORCH_LOOK } from '../wreckScorchView';

/**
 * The last leg's soot (#1710): the wreck scorch's soot and char, no ember
 * (the window's own flames are the fire). Taste call (colour-lighting): a
 * guess, not yet seen by David.
 */
const SOOT_LOOK = {
	...WRECK_SCORCH_LOOK,
	opacity: 0.88,
	ember: [
		[0, 0, 0],
		[0, 0, 0]
	],
	stretch: SOOT_STREAKS.stretch
} as const;

/** What the view reads of the run's buildings: their record, and their rubble's phase. */
export interface StageSource {
	readonly state: RuinState;
	phase(id: number, now: number): RubblePhase | null;
}

export interface RuinStageView {
	readonly meshes: readonly Mesh[];
	/** Every fixed step (#813): the run's clock (ms), and what the ruins said this step. */
	step(clock: number, events: readonly RuinEvent[], ruins: StageSource): void;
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
	const sootCap = sootStreakCap(lowPower);
	claimFx('sootStreaks', lowPower, 2 * sootCap);
	const soot = createWreckScorchPool(sootCap);
	const sootView = createWreckScorchView(
		scene,
		sootCap,
		{
			...SOOT_LOOK,
			hazeRange: look.hazeRange
		},
		'Last-leg soot'
	);
	/** Which building each soot mark is on, to take them away when it falls. */
	const sootOn = new Map<WreckScorch, number>();
	noShadow([view.mesh, sootView.mesh], 'vfx');
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
	let seconds = 0;
	let drawn = 0;
	/** Piles still pouring their heavy column. */
	const piles = new Set<number>();
	const top = (id: number) => smokeWindows(layout, id, STAGE_SMOKE.top);

	const news = new RuinNews();

	/** In stage `s` since `since` (s): of too many for the smoke's few slots, the newest keep them. */
	function stage(id: number, s: DamageStage, since: number) {
		// Its light smoke gives way, a page that missed the stage between too (#3986).
		if (s !== 'light') smoke.set('light', id, [], since);
		if (s === 'light') smoke.set('light', id, top(id), since);
		else if (s === 'medium') smoke.set('heavy', id, top(id), since);
		else {
			// The heavy stage burns from a few windows, the last leg from every floor.
			const n = s === 'heavy' ? STAGE_SMOKE.windows.heavy : STAGE_SMOKE.windows.lastLeg;
			smoke.set('heavy', id, top(id), since);
			smoke.set('fire', id, fireWindows(layout, id, n), since);
			if (s === 'lastLeg') smear(id);
		}
	}

	/** Its last leg: soot up the wall over a few of its burning windows. */
	function smear(id: number) {
		const burning = burnWindows(layout, id, STAGE_SMOKE.windows.lastLeg);
		for (const w of sootWindows(burning, sootPerBuilding(lowPower))) {
			const mark = placeWreckScorch(soot, sootStreak(w), seconds);
			sootOn.set(mark, id);
		}
	}

	/** Coming down: its smoke, fire and soot go. */
	function fall(id: number) {
		smoke.stop(id);
		dropWreckScorch(soot, (m) => sootOn.get(m) === id);
		piles.delete(id);
	}

	/** Rubble since `since`: its heavy column. */
	function pile(id: number, since: number) {
		smoke.set('heavy', id, rubbleShape(layout, id).fires, since);
		piles.add(id);
	}

	/** Shown as the run has it, its events never heard (#3986). */
	function catchUp({ id, hurt, was, since }: Missed, ruins: StageSource) {
		if (hurt.fallAt !== undefined) {
			fall(id);
			if (hurt.settled && ruins.phase(id, seconds) !== 'quiet') pile(id, since);
		} else if (hurt.level > was.level)
			stage(id, DAMAGE_STAGES[hurt.level - 1]!, hurt.lastLegAt ?? since);
	}

	return {
		meshes: [view.mesh, sootView.mesh],
		step(clock, events, ruins) {
			seconds = clock / 1000;
			news.at(seconds);
			for (const e of events) {
				const id = e.building;
				if (!news.hear(e)) continue;
				if (e.kind === 'stage' && e.stage) stage(id, e.stage, seconds);
				else if (e.kind === 'fall') fall(id);
				else if (e.kind === 'settle') {
					fall(id);
					pile(id, seconds);
				}
			}
			for (const m of news.missed(ruins.state)) catchUp(m, ruins);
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
			sootView.frame(soot, seconds);
		},
		reset() {
			news.reset();
			smoke.reset();
			piles.clear();
			clearWreckScorch(soot);
			sootOn.clear();
			// A new run's clock starts at 0.
			seconds = drawn = 0;
			sootView.frame(soot, seconds);
			view.frame(smoke.system, seconds, budget);
		}
	};
}
