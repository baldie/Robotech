/**
 * Whether an Alpha Fighter is up in the air (#4364): what sends the Invid up after it
 * (./airHunt), and on a page's first load nothing more than this. On its wheels it is not,
 * nor in its hangar, nor once its pilot has bailed out.
 */
import type { AlphaFlight } from './alphaFlight';

export const airborne = (flight: AlphaFlight | undefined): boolean =>
	flight?.phase === 'lift' || flight?.phase === 'fly' || flight?.phase === 'land';
