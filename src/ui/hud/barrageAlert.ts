/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs for the test-first commit (#1618) */
/**
 * The barrage's HUD alert (#1618): for a pilot inside a building in the red
 * ring, who cannot see the ring. Plain words, a countdown, and an arrow
 * pointing out of the ring. The look is in ../theme.css (taste:ui).
 */
import type { BarrageView } from '../../core/beacon/barrage';

/** What the alert says: its headline and the line under it. Null: no alert. */
export interface AlertWords {
	readonly title: string;
	readonly line: string;
}

export function alertWords(_view: BarrageView | null): AlertWords | null {
	return null;
}

/**
 * The arrow's turn on screen (radians, clockwise from straight up): the way
 * out (`away`, a heading about +y) seen from a camera facing `cameraYaw`.
 */
export function arrowTurn(_away: number, _cameraYaw: number): number {
	return NaN;
}
