// The open ground a Soldier (#3424, ./soldier) walks: on its own, since ./scout keeps one that is shoved on it too (#3967).
import type { CityLayout } from '../city/layout';
import { isGone, type World } from '../world/world';
import { INDOORS } from './indoors';
import { openGround, sameFallen, type OpenGround } from './openGround';

interface KeptGround {
	readonly down: readonly number[];
	/** What had left the world as it was made (`World.gone`, one set that each run fills afresh). */
	readonly gone: ReadonlySet<unknown>;
	readonly ground: OpenGround;
}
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
	let sameGone = kept !== undefined && kept.gone.size === goneSize;
	if (sameGone && gone)
		for (const p of gone)
			if (!kept!.gone.has(p)) {
				sameGone = false;
				break;
			}
	if (kept && sameGone && sameFallen(layout.buildings.length, fallen, kept.down))
		return kept.ground;
	const down: number[] = [];
	for (let k = 0; k < layout.buildings.length; k++) if (fallen(k)) down.push(k);
	const boxes = world.boxes.filter((e) => !isGone(world, e));
	const ground = openGround(layout, boxes, down, INDOORS.outside);
	grounds.set(world, { down, gone: new Set(gone), ground });
	return ground;
}
