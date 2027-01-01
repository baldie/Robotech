/**
 * The smoke a blast leaves, as evidence (#4056): there to be seen by whoever comes by
 * after, for as long as it hangs. The bang itself is over in its tick, and #4057's.
 *
 * How long it hangs is set here and not read off the picture, whose puffs are fewer on a
 * weak machine. A house's is the time its rubble burns and smokes, which is core's own.
 */
import { RUIN_STAGES } from '../../city/ruin';
import type { Vec3 } from '../../math';
import type { RunRules } from '../../run';
import { blastsIn, type Blast } from './blasts';
import type { Fact } from './evidence';
import { NO_FACTS, type Producer } from './producers';

/** Starting values, as ./evidence `LIMITS` are. `life` in ticks, the rest in metres; `up`: how far over the blast its middle hangs. */
export const SMOKE = {
	/** A mine or a missile: as long as its cloud is drawn, about a second and a half. */
	burst: { life: 92, radius: 4, up: 2, sight: { strength: 0.5, reach: 90 } },
	/** A car: its wreck burns and smokes 13 s. The wisp it keeps for good after that is no news. */
	car: { life: 780, radius: 3, up: 3, sight: { strength: 0.6, reach: 110 } },
	/** A house, `up` over where its roof was: the dust, then its rubble burning and smoking. */
	house: { life: RUIN_STAGES.smokeS * 60, up: 2, sight: { strength: 0.8, reach: 160 } }
} as const;

/** Over the middle of house `building`, and how far it spreads. */
function overHouse(building: number, rules: RunRules): { at: Vec3; radius: number } | null {
	const b = rules.scouts?.world.layout.buildings[building];
	if (!b) return null;
	const { x0, x1, z0, z1 } = b.lot;
	const top = Math.max(...b.parts.map((p) => p.y1), 0);
	return {
		at: { x: (x0 + x1) / 2, y: top + SMOKE.house.up, z: (z0 + z1) / 2 },
		radius: Math.min(x1 - x0, z1 - z0) / 2
	};
}

function smokeOf({ kind, key, at, building }: Blast, rules: RunRules): Fact | null {
	if (kind === 'house') {
		const over = building === undefined ? null : overHouse(building, rules);
		const { life, sight } = SMOKE.house;
		return over && { source: 'trail', key, ...over, channels: { sight }, life };
	}
	if (!at) return null;
	const { life, radius, up, sight } = SMOKE[kind === 'car' ? 'car' : 'burst'];
	const over = { x: at.x, y: at.y + up, z: at.z };
	return { source: 'trail', key, at: over, radius, channels: { sight }, life };
}

export const aftermath: Producer = ({ step, rules, tick }) => {
	const blasts = blastsIn(step, tick);
	return blasts.length ? blasts.flatMap((b) => smokeOf(b, rules) ?? []) : NO_FACTS;
};
