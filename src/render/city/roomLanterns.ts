// The paper lanterns hung indoors (#1318: the White Dragon's), swung as the
// shotengai's are (#1056, core/city/lanterns): every shake the city hands the
// street's lanterns, main.ts hands these too, on the same fixed step. One hub
// for the run; an interior's office view (render/city/officeView) adopts its
// room's swing while it is drawn and lets it go when it is disposed. View
// only: nothing reads a swing but the drawing.
import type { LanternCause, LanternSwing } from '../../core/city/lanterns';
import type { Vec3 } from '../../core/math';

export interface RoomLanterns {
	/** A swing drawn now, until the returned call lets it go. */
	adopt(swing: LanternSwing): () => void;
	/** A shake at `at` (a hit on the street or a building, a foot coming down), `delayMs` on. */
	kick(cause: LanternCause, at: Vec3, weight?: number, delayMs?: number): void;
	/** A hit on the hull outside (#743), over (x, z). */
	shipHit(x: number, z: number): void;
	/** Every fixed step: `dtMs` of game time (0 while paused). */
	step(dtMs: number): void;
	/** A new run: every one still. */
	reset(): void;
	/** How many swings are adopted now: for the tests. */
	readonly size: number;
}

export function createRoomLanterns(): RoomLanterns {
	const swings = new Set<LanternSwing>();
	return {
		adopt(swing) {
			swings.add(swing);
			return () => swings.delete(swing);
		},
		kick(cause, at, weight, delayMs) {
			for (const s of swings) s.kick(cause, at, weight, delayMs);
		},
		shipHit(x, z) {
			for (const s of swings) s.shipHit(x, z);
		},
		step(dtMs) {
			for (const s of swings) s.step(dtMs / 1000);
		},
		reset() {
			for (const s of swings) s.reset();
		},
		get size() {
			return swings.size;
		}
	};
}

/** The run's one hub: the city's shakes go in through main.ts, the office views adopt. */
export const roomLanterns: RoomLanterns = createRoomLanterns();
