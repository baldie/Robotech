/**
 * The MIA camera's swing kept out of the buildings (#3090): the eye solved the
 * way main.ts solves it, for a machine killed at a spot in a real city. Shared
 * by the sample (miaClear.test) and the sweep (miaClear.sweep.test, #472).
 */
import { cityLayout } from '../city/simCity';
import type { CityLayout } from '../city/layout';
import type { Box } from '../collision/proxy';
import type { Mia } from '../death/death';
import { streetView } from '../guardian/view';
import { rotateVector, type Vec3 } from '../math';
import { levelAt } from '../spare/takeoff';
import { cityWorld, solidBoxes } from '../world/city';
import { boxCaster, chaseCamera, clipBoom, type BoomCast, type ChaseView } from './chase';
import {
	cityVolume,
	HOLD_CLEARANCE,
	hullCast,
	keepInHull,
	nearestCast,
	type HullVolume
} from './hull';
import { boomReach, clearTurn, MIA_CLEAR } from './miaTurn';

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

/** The solid box `p` is inside, or null. */
export function boxAt(boxes: readonly Box[], p: Vec3): Box | null {
	for (const b of boxes) {
		const q = b.orientation;
		const o = rotateVector(
			{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
			{ x: p.x - b.center.x, y: p.y - b.center.y, z: p.z - b.center.z }
		);
		if (Math.abs(o.x) < b.half.x && Math.abs(o.y) < b.half.y && Math.abs(o.z) < b.half.z) return b;
	}
	return null;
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
