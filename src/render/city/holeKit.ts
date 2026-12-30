/**
 * Macross City's bullet holes (#483), and the Earth town's (#4099): the pool, the faces a round can mark
 * (the city's collision boxes without the cars, which are knocked about and
 * blown up, and with the sidewalks, lawns and median), what the ground is (grass or concrete, core/city/surface) and
 * the view, together. main.ts fetches this the first time a round lands in
 * the city, so a space run never downloads it.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Box } from '../../core/collision/proxy';
import { claimFx } from '../../core/city/fxBudget';
import { groundSlabs, groundTop, slabBoxes } from '../../core/city/ground';
import type { CityLayout } from '../../core/city/layout';
import { groundSurface } from '../../core/city/surface';
import { scorchSurfaces } from '../../core/exhaust/scorch';
import {
	clearHoles,
	createHolePool,
	dropHoles,
	HOLE_CAP,
	HOLE_CAP_LOW_POWER,
	layHoles,
	type HolePool,
	type HoleShot
} from '../../core/gun/holes';
import type { Bled } from '../../core/earth/bleed';
import { layBleed } from '../../core/earth/bleedMarks';
import { landTop } from '../../core/earth/land';
import { markSolids, onSwingDoor, swingDoorsIn } from '../../core/earth/shotMarks';
import type { Vec3 } from '../../core/math';
import { createHoleView, HOLE_LOOK, type HoleView } from '../holeView';
import { cityLookOf } from './haze';

export interface HoleKit {
	readonly pool: HolePool;
	readonly view: HoleView;
	/** Rounds fired this frame that will land in the city. */
	shoot(shots: readonly HoleShot[], now: number): void;
	/** An Earth garage's door starts up (#4099): its marks go with it, and it takes no more. */
	openGarage(garage: number): void;
	/** What the Invid bled this step (#3236). */
	bleed(bled: readonly Bled[], now: number): void;
	/** Draws the marks at `now`, seconds on the holes' clock. */
	frame(now: number): void;
	/** A new run: every mark gone. */
	clear(): void;
	dispose(): void;
}

/** Whether `p` is in or on `b`, which stands square to the axes. */
const inBox = ({ center: c, half: h }: Box, p: Vec3) =>
	Math.abs(p.x - c.x) < h.x + 0.01 &&
	Math.abs(p.y - c.y) < h.y + 0.01 &&
	Math.abs(p.z - c.z) < h.z + 0.01;

export function createHoleKit(
	scene: Scene,
	layout: CityLayout,
	{ lowPower }: { lowPower: boolean }
): HoleKit {
	const cap = lowPower ? HOLE_CAP_LOW_POWER : HOLE_CAP;
	const pool = createHolePool(cap);
	// The city's boxes without its cars, and the raised ground over the road.
	// A cut slab (#664) as its strips, so no hole lies over the avenue's road.
	const slabs = groundSlabs(layout).flatMap((g) => slabBoxes(g));
	const solids = markSolids(layout);
	// The Earth town's garages whose doors have rolled up this run (#4099): no door there to mark.
	const open = new Set<number>();
	const surfaces = scorchSurfaces([...solids.map((s) => s.box), ...slabs], (i) => {
		const garage = solids[i]?.garage;
		return garage !== undefined && open.has(garage);
	});
	const doors = swingDoorsIn(layout);
	const ground = (at: Vec3) => groundSurface(layout, at);
	const land = {
		top: (x: number, z: number) => groundTop(layout, x, z),
		land: (x: number, z: number) => landTop(layout, x, z)
	};
	// Two triangles a mark, every slot full: its share of the effects' slice (#519).
	claimFx('bulletHoles', lowPower, 2 * cap);
	const view = createHoleView(scene, cap, { ...HOLE_LOOK, hazeRange: cityLookOf(scene).hazeRange });
	return {
		pool,
		view,
		shoot(shots, now) {
			const on = doors.length ? shots.filter((s) => !onSwingDoor(doors, s.to)) : shots;
			if (on.length) layHoles(pool, surfaces, on, now, ground);
		},
		openGarage(garage) {
			open.add(garage);
			for (const s of solids) if (s.garage === garage) dropHoles(pool, (m) => inBox(s.box, m));
		},
		bleed(bled, now) {
			layBleed(pool, surfaces, land, bled, now);
		},
		frame(now) {
			view.frame(pool, now);
		},
		clear() {
			clearHoles(pool);
			open.clear();
			view.frame(pool, 0);
		},
		dispose() {
			view.dispose();
		}
	};
}
