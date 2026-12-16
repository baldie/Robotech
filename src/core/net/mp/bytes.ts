/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs for the test-only commit (#1557) */
/**
 * The room's bytes, measured (#1559): a typed stub until the code lands.
 */
import type { RoomUp } from './messages';

export function wireBytes(_message: unknown): number {
	return 0;
}

export function snapBytes(_seats: number): number {
	return Number.NaN;
}

export function withRepeats(_sent: readonly RoomUp[]): RoomUp[] {
	return [];
}

export function upBytesPerSecond(_options: {
	readonly repeats: boolean;
	readonly seconds?: number;
}): number {
	return Number.NaN;
}
