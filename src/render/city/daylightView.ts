/* eslint-disable @typescript-eslint/no-unused-vars, require-yield -- stubs */
// The daylight in an abandoned house, drawn (#2892). Stub.
import type { Scene } from '@babylonjs/core/scene';
import type { Interior } from '../../core/city/interior';

export const DAY_LOOK = { dark: [0.23, 0.26, 0.35] } as const;

export interface DayMap {
	dispose(): void;
}

export function* dayMapSteps(
	_scene: Scene,
	_inside: Interior
): Generator<void, DayMap | null, void> {
	return { dispose() {} };
}

export function dayToneAt(
	_scene: Scene,
	_x: number,
	_y: number,
	_z: number
): readonly [number, number, number] {
	return [1, 1, 1];
}
