// The open ground a Soldier (#3424, ./soldier) walks: on its own, since ./scout keeps one that is shoved on it too (#3967).
import type { CityLayout } from '../city/layout';
import type { World } from '../world/world';
import { INDOORS } from './indoors';
import { groundNow, sameFallen, type KeptGround, type OpenGround } from './openGround';

const grounds = new WeakMap<World, KeptGround>();
/**
 * The open ground as somebody its size has it: between cars, not over them. Made
 * again when a house comes down, or what has left the street is not what had.
 */
export function soldierGround(
	layout: CityLayout,
	world: World,
	fallen: (building: number) => boolean = () => false
): OpenGround {
	const kept = grounds.get(world);
	const gone = world.gone;
	const goneSize = gone?.size ?? 0;
	let sameGone = kept !== undefined && kept.mark.gone.size === goneSize;
	if (sameGone && gone)
		for (const p of gone)
			if (!kept!.mark.gone.has(p)) {
				sameGone = false;
				break;
			}
	if (kept && sameGone && sameFallen(layout.buildings.length, fallen, kept.mark.down))
		return kept.ground;
	const now = groundNow(layout, world, fallen, INDOORS.outside, kept);
	grounds.set(world, now);
	return now.ground;
}
