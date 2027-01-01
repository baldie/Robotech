/** The Invid in the air after a jet (#4364). A stub, for the tests to fail on. */
import type { Vec3 } from '../math';

/** One of them on the wing: its own, on its record (`Scout.wing`). */
export interface Wing {
	readonly phase: 'waits' | 'swell' | 'hunt' | 'down';
	readonly v: Vec3;
}

/** What `RunRules.alphaHangar` brings with it for them. */
export const AIR_CODE = {} as const;
