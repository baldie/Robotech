// What liftOverhead.test.ts and liftOverhead.sweep.test.ts share (#2713).
import { createLift } from '../spacy/lift';

export const facing = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
export const riding = (ride: 'down' | 'up' | null, deck: number) => ({
	...createLift(),
	ride,
	deck
});
