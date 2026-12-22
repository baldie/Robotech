// Inside a hurt building, seen (#1709, after #1632): from its heavy stage,
// heavy smoke and dust under the ceiling of the floor the pilot stands on;
// in its last leg, fire on that floor too, in its seeded burning rooms. Render
// only reads: each fixed step it reads the building the pilot's feet are in,
// its `Ruins.damageStage` and whether it stands, and stops on its `fall`
// event; the smoke moves on the steps' clock. One cel smoke pool
// (core/smoke/insideSmoke), one draw call.
// `?insidesmoke=off` (view) leaves it out, and #531's haze round the pilot
// (render/city/ruinView) comes back at the last leg: today's look.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import { seeded } from '../../core/breach/random';
import type { CityLayout } from '../../core/city/layout';
import { buildingAt } from '../../core/city/interior';
import type { DamageStage, RuinEvent } from '../../core/city/ruin';
import { ceilingSpots } from '../../core/city/wreck';
import { claimFx } from '../../core/city/fxBudget';
import {
	burningRooms,
	createInsideSmoke,
	firesNear,
	floorAt,
	INSIDE_SMOKE,
	type InsideStage
} from '../../core/smoke/insideSmoke';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { createSmokeView } from '../smokeView';
import { noShadow } from '../shadowPolicy';
import type { CityLook } from './looks';
import { RUIN_SMOKE_LOOK } from './ruinView';

/** What the view reads of the run's buildings. */
export interface InsideSource {
	damageStage(id: number): DamageStage | null;
	standing(id: number): boolean;
}

export interface RuinInsideView {
	readonly meshes: readonly Mesh[];
	/**
	 * Every fixed step (#813): `dtMs` of game time, the step's ruin events,
	 * the pilot's feet (null off foot), and where the eye looks on the ground
	 * plane (radians, as core/city/wreck SpotsAround `facing`).
	 */
	step(
		dtMs: number,
		events: readonly RuinEvent[],
		ruins: InsideSource,
		feet: Vec3 | null,
		facing: number
	): void;
	/** Every frame: the smoke moved on by the steps' clock, and drawn. */
	draw(): void;
	/** A new run: nothing smokes. */
	reset(): void;
}

/** Flames stand this far (m) over the floor's top, so none is born under it. */
const FLAME_FOOT = 0.25;

export function createRuinInsideView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{ lowPower }: { lowPower: boolean }
): RuinInsideView {
	const smoke = createInsideSmoke({ lowPower, rnd: seeded(1709) });
	claimFx('insideSmoke', lowPower, 2 * smoke.capacity);
	const view = createSmokeView(scene, 'Smoke inside a hurt building', smoke.capacity, {
		...RUIN_SMOKE_LOOK,
		key: look.key,
		haze: look.haze,
		hazeRange: look.hazeRange
	});
	// Soft smoke and glow, as every smoke pool: a shadow of a puff reads as a stain.
	noShadow([view.mesh], 'vfx');
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
	const spotRnd = seeded(1710);
	let seconds = 0;
	let drawn = 0;
	/** Where, in what stage and on what floor it was last laid. */
	let laid: { id: number; stage: InsideStage; at: Vec3; k: number; facing: number } | null = null;

	function stop() {
		if (laid) smoke.set(laid.id, null, { smoke: [], dust: [], fires: [] }, seconds);
		laid = null;
	}

	/** The building the pilot's feet were in last step, -1 for none. */
	let wasIn = -1;

	function lay(id: number, stage: InsideStage, feet: Vec3, facing: number, walkedIn: boolean) {
		const k = floorAt(feet.y).k;
		if (
			laid &&
			laid.id === id &&
			laid.stage === stage &&
			laid.k === k &&
			Math.hypot(feet.x - laid.at.x, feet.z - laid.at.z) < INSIDE_SMOKE.relay &&
			Math.abs(Math.atan2(Math.sin(facing - laid.facing), Math.cos(facing - laid.facing))) <
				INSIDE_SMOKE.turn
		)
			return;
		const ceiling = ceilingSpots(layout, id, feet, spotRnd, INSIDE_SMOKE.around);
		if (!ceiling.length) {
			stop();
			return;
		}
		if (laid && laid.id !== id) stop();
		const fires =
			stage === 'lastLeg'
				? firesNear(burningRooms(layout, id, feet), feet).map((p) => ({
						...p,
						y: p.y + FLAME_FOOT
					}))
				: [];
		const ahead = { facing };
		smoke.set(
			id,
			stage,
			{
				smoke: [
					...ceiling,
					...ceilingSpots(layout, id, feet, spotRnd, { ...INSIDE_SMOKE.ahead, ...ahead })
				],
				dust: ceilingSpots(layout, id, feet, spotRnd, { ...INSIDE_SMOKE.dustAround, ...ahead }),
				fires
			},
			seconds,
			walkedIn
		);
		laid = { id, stage, at: { ...feet }, k, facing };
	}

	return {
		meshes: [view.mesh],
		step(dtMs, events, ruins, feet, facing) {
			seconds += dtMs / 1000;
			for (const e of events) if (e.kind === 'fall' && laid?.id === e.building) stop();
			const id = feet ? buildingAt(layout, feet.x, feet.z) : -1;
			const stage = id >= 0 && ruins.standing(id) ? ruins.damageStage(id) : null;
			if (!feet || (stage !== 'heavy' && stage !== 'lastLeg')) stop();
			else lay(id, stage, feet, facing, id !== wasIn);
			wasIn = id;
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
			laid = null;
			wasIn = -1;
			drawn = seconds;
			view.frame(smoke.system, seconds, budget);
		}
	};
}
