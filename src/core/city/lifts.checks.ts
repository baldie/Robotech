// What lifts.test.ts and lifts.sweep.test.ts share (#2713).
import { interiorFor, type Interior } from './interior';
import { macrossCity } from './levels';
import { hasLift, liftFor, type Lift } from './lifts';

export const layout = macrossCity(1);
export const lifts: { inside: Interior; lift: Lift }[] = [];
layout.buildings.forEach((b, id) => {
	if (!hasLift(b)) return;
	const inside = interiorFor(layout, id);
	const lift = liftFor(layout, inside);
	if (lift) lifts.push({ inside, lift });
});
