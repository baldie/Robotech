/** The depots' store console (#2176): typed stubs, for the tests that come before the code. */
import { box, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { ItemRef } from './kits';

export const CONSOLE_ITEM: ItemRef = 'storeconsole/console';

export const CONSOLE = { half: 0, back: 0, front: 0, height: 0 };

export interface ConsoleSpot extends Vec3 {
	readonly yaw: number;
}

export function consoleBox(c: ConsoleSpot): Box {
	return box(c, { x: 0, y: 0, z: 0 });
}

export function consoleGap(_c: ConsoleSpot, _x: number, _z: number): number {
	return Infinity;
}
