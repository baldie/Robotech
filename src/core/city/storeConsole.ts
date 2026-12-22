/**
 * The depots' store console (#2176, David with a reference image): the
 * two-screen console, one mint screen and one blue, from EH98's Low Poly
 * Sci-Fi Station (the `storeconsole` kit). One stands in each depot's room
 * under its blockhouse (placed by core/city/bunkerDress) and one in the bunker
 * below, its hangar's hall (core/city/spacyHangar). The store opens to a pilot
 * who steps up to one, and only there (core/run `storeNow`).
 *
 * This file is the prop alone: its size, its box, and how far a pilot is from
 * it. Which consoles a city has is core/depot/console. Engine-free.
 */
import { box, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { Placement } from './dressing';
import type { ItemRef } from './kits';

export const CONSOLE_ITEM: ItemRef = 'storeconsole/console';

/** The console as the kit bakes it (metres): its half width, how far it runs behind and before its origin, its height. */
export const CONSOLE = { half: 0.82, back: 0.35, front: 0.418, height: 1.5 } as const;

/** Where a console stands: its origin on the floor, its screens facing +z turned by `yaw`. */
export interface ConsoleSpot extends Vec3 {
	readonly yaw: number;
}

/** The console drawn: the kit's item at its spot. */
export function consolePlacement(c: ConsoleSpot): Placement {
	return { item: CONSOLE_ITEM, x: c.x, y: c.y, z: c.z, yaw: c.yaw, scale: 1, prop: -1 };
}

/** Its box, solid: every console stands square to its room's walls. */
export function consoleBox(c: ConsoleSpot): Box {
	const s = Math.sin(c.yaw),
		k = Math.cos(c.yaw);
	const depth = (CONSOLE.front + CONSOLE.back) / 2;
	const mid = (CONSOLE.front - CONSOLE.back) / 2;
	const alongX = Math.abs(s) > 0.5;
	return box(
		{ x: c.x + s * mid, y: c.y + CONSOLE.height / 2, z: c.z + k * mid },
		{
			x: alongX ? depth : CONSOLE.half,
			y: CONSOLE.height / 2,
			z: alongX ? CONSOLE.half : depth
		}
	);
}

/** How far (x, z) is from the console's sides on plan (m): 0 against it or in it. */
export function consoleGap(c: ConsoleSpot, x: number, z: number): number {
	const s = Math.sin(c.yaw),
		k = Math.cos(c.yaw);
	const dx = x - c.x,
		dz = z - c.z;
	// Its own frame: across it, and out of its front.
	const across = Math.max(0, Math.abs(dx * k - dz * s) - CONSOLE.half);
	const out = dx * s + dz * k;
	return Math.hypot(across, Math.max(0, out - CONSOLE.front, -CONSOLE.back - out));
}
