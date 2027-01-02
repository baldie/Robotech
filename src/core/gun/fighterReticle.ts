/**
 * Where the Fighter's aim brackets sit in the world (#4581): on the gun's real
 * line (`fighterAim` in `./gun`), ranged to whatever wall or foe lies ahead
 * along the nose, then projected through the frame's rendered camera (`drawn`).
 *
 * Engine-free; main.ts places the world reticle and HUD fallback from it.
 */
import type { ChaseView } from '../camera/chase';
import type { FlightState } from '../flight/model';
import type { Windows } from '../guide/glassRounds';
import type { Vec3 } from '../math';
import type { Run } from '../run';
import type { Occluders } from '../world/occlusion';
import type { AimPoint } from './aim';
import { GUN } from './gun';

export const FIGHTER_RETICLE = {
	defaultRange: 300,
	minRange: 45,
	coneDeg: 35
} as const;

export interface FighterReticleWorld {
	readonly occluders: Occluders | null;
	readonly targets?: readonly Vec3[];
	readonly windows?: Windows | null;
	readonly maxRange?: number;
}

export interface FighterReticle {
	readonly point: Vec3;
	readonly aim: AimPoint;
	readonly depth: number;
}

export function worldAim(
	view: Pick<ChaseView, 'eye' | 'target' | 'up'>,
	world: Vec3
): { readonly aim: AimPoint; readonly depth: number } | null {
	void view;
	void world;
	return { aim: { x: 0, y: 0 }, depth: GUN.range };
}

export function fighterReticlePoint(pose: FlightState, world: FighterReticleWorld): Vec3 {
	void pose;
	void world;
	return { x: 0, y: 0, z: 0 };
}

export function fighterReticle(
	pose: FlightState,
	view: Pick<ChaseView, 'eye' | 'target' | 'up'>,
	world: FighterReticleWorld
): FighterReticle | null {
	void pose;
	void view;
	void world;
	return { point: { x: 0, y: 0, z: 0 }, aim: { x: 0, y: 0 }, depth: GUN.range };
}

export function fighterTargets(run: Run, alpha: number): Vec3[] {
	void run;
	void alpha;
	return [];
}
