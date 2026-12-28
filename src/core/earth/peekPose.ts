/**
 * `?shotpeek=<house>:<side>` (#3237, capture and test only; `sim`): an Invid
 * Scout that has lost its quarry, just come to one side of a house to peek in.
 * `side`: 0 the house's low x, 1 its high x, 2 its low z, 3 its high z.
 */
import type { Run, RunRules } from '../run';
import { PLACES, scoutAt, SCOUT_SEARCH, sidesOf, type Scout, type ScoutWorld } from './scout';

export interface PeekStage {
	readonly kind: 'peek';
	readonly house: number;
	readonly side: number;
}

export function pickShotPeek(search: string): PeekStage | null {
	const [, house, side] =
		/^(\d+):([0-3])$/.exec(new URLSearchParams(search).get('shotpeek') ?? '') ?? [];
	return house && side ? { kind: 'peek', house: Number(house), side: Number(side) } : null;
}

/** A Scout come to peek in at `side` of `house`; null where nothing can stand there. */
export function scoutPeeking(w: ScoutWorld, house: number, side: number): Scout | null {
	const lot = w.layout.buildings[house]?.lot;
	const at = lot && sidesOf(lot, PLACES.off)[side];
	if (!at) return null;
	// The place on that side: off its walls, which on a pre-built home (#2912) stand in from its lot.
	const facing = (p: typeof at) => Math.atan2(p.look.x - p.x, p.look.z - p.z);
	const place = w.places.hiding.findIndex(
		(p) => p.building === house && Math.cos(facing(p) - facing(at)) > 0.9
	);
	const spot = w.places.hiding[place];
	if (!spot) return null;
	const s = scoutAt(w, spot, facing(spot));
	const from = s.position;
	return {
		...s,
		alert: { ...s.alert, state: 'heard', at: from },
		mind: {
			...s.mind,
			place,
			looked: [place],
			search: { from, goal: from, left: SCOUT_SEARCH.corners - 1, ms: 0 }
		}
	};
}

/** `run` with its Scouts one, peeking in there; the same run where it cannot. */
export function peekPose(run: Run, rules: RunRules, house: number, side: number): Run {
	const scout = rules.scouts && scoutPeeking(rules.scouts.world, house, side);
	return scout ? { ...run, scouts: [scout] } : run;
}
