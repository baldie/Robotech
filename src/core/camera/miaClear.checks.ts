/**
 * The MIA camera's swing kept out of the buildings (#3090): the eye solved the
 * way main.ts solves it, for a machine killed at a spot in a real city. Shared
 * by the sample (miaClear.test) and the sweep (miaClear.sweep.test, #472).
 */
import { expect } from 'vitest';
import { cityLayout } from '../city/simCity';
import type { CityLayout } from '../city/layout';
import { rayBox, type Box } from '../collision/proxy';
import type { Mia } from '../death/death';
import { streetView } from '../guardian/view';
import { length, sub, type Vec3 } from '../math';
import { seeded } from '../breach/random';
import { levelAt } from '../spare/takeoff';
import { cityWorld, solidBoxes } from '../world/city';
import { boxCaster, chaseCamera, clipBoom, type BoomCast, type ChaseView } from './chase';
import {
	cityHold,
	cityVolume,
	HOLD_CLEARANCE,
	hullCast,
	keepInHull,
	nearestCast,
	type HullVolume
} from './hull';
import { boomReach, clearTurn, CLOSE_SLACK, killerAngle, MIA_CLEAR } from './miaTurn';

const c = HOLD_CLEARANCE.craft;

export interface MiaCity {
	readonly layout: CityLayout;
	readonly solid: readonly Box[];
	readonly volume: HullVolume;
	readonly cast: BoomCast;
}

export function miaCity(seed: number): MiaCity {
	const layout = cityLayout('', seed);
	const solid = solidBoxes(cityWorld(layout));
	const volume = cityVolume(layout);
	return { layout, solid, volume, cast: nearestCast(boxCaster(solid), hullCast(volume, c)) };
}

/** The solid box `p` is inside (its cut corners and slopes left out), or null. */
export function boxAt(boxes: readonly Box[], p: Vec3): Box | null {
	return boxes.find((b) => rayBox(b, p, { x: 0, y: 1, z: 0 }, 1e-3) === 0) ?? null;
}

/** The form: how far from fighter to the walkers, and how far Battloid stands. */
export const FORMS = {
	fighter: { progress: 0, stand: 0 },
	guardian: { progress: 1, stand: 0 },
	battloid: { progress: 1, stand: 1 }
} as const;

export interface Kill {
	readonly at: Vec3;
	readonly yaw: number;
	readonly from: Vec3;
	readonly form: keyof typeof FORMS;
}

/** The seat before the swing, and the eye drawn at each `progress` of it. */
export function miaEyes(city: MiaCity, kill: Kill, progresses: readonly number[]) {
	const pose = { position: kill.at, orientation: levelAt(kill.yaw), speed: 0 };
	const { progress, stand } = FORMS[kill.form];
	const seat = streetView(chaseCamera(pose, null, 16, 0.2), pose, progress, stand);
	const before = keepInHull(clipBoom(seat, kill.at, city.cast, null, 16).view, city.volume, c);
	const mia: Mia = { atMs: 0, afoot: false, at: kill.at, from: kill.from };
	const drawn = progresses.map((k): ChaseView => {
		const turned = clearTurn(before, mia, k, boomReach(city.cast), MIA_CLEAR.craft);
		return keepInHull(turned, city.volume, c);
	});
	return { before, drawn };
}

/** Every stop of the swing looked at: 0, the seat, to 1, its end. */
export const STEPS = Array.from({ length: 21 }, (_, i) => i / 20);

/**
 * `kills` random kills over a clear line in the city, each form in turn, the
 * whole swing in no building and the wreck kept in the frame. Returns how many
 * ended facing the killer.
 */
export function checkSwings(city: MiaCity, kills: number, seed: number): number {
	const r = seeded(seed);
	const { x0, x1, z0, z1 } = cityHold();
	const forms = Object.keys(FORMS) as (keyof typeof FORMS)[];
	const heights = { fighter: 25, guardian: 6, battloid: 11.37 };
	let done = 0;
	let faced = 0;
	for (let tries = 0; done < kills && tries < kills * 40; tries++) {
		const form = forms[done % forms.length]!;
		const at = { x: x0 + r() * (x1 - x0), y: heights[form], z: z0 + r() * (z1 - z0) };
		const bearing = r() * Math.PI * 2;
		const far = 40 + r() * 160;
		const from = { x: at.x + Math.cos(bearing) * far, y: 9, z: at.z + Math.sin(bearing) * far };
		const yaw = r() * Math.PI * 2;
		if (city.volume.depth(at) < 5 || city.volume.depth(from) < 5) continue;
		const near = city.solid.filter(
			(b) => Math.hypot(b.center.x - at.x, b.center.z - at.z) < Math.hypot(b.half.x, b.half.z) + 45
		);
		if (boxAt(near, at) || boomReach(city.cast)(at, from) < far - 6) continue;
		const kill: Kill = { at, yaw, from, form };
		const { before, drawn } = miaEyes(city, kill, STEPS);
		// A seat already against a wall (the chase boom's nearest reach) is not the swing's.
		if (boxAt(near, before.eye)) continue;
		done++;
		const where = `city ${city.layout.seed} ${JSON.stringify(kill)}`;
		const off = (v: ChaseView) => length(sub(v.eye, at));
		const least = Math.min(MIA_CLEAR.craft.nearest, off(before) * CLOSE_SLACK) - 1e-6;
		for (const v of drawn) {
			expect(boxAt(near, v.eye), `${where}: in a building`).toBeNull();
			expect(off(v), `${where}: too near the wreck`).toBeGreaterThanOrEqual(least);
		}
		if (Math.abs(killerAngle(drawn.at(-1)!, at, from)) < 0.02) faced++;
	}
	expect(done).toBe(kills);
	return faced;
}
