// What the Accelerate button's tests share (#3294).
import type { FootIntent } from '../onfoot/pilot';
import { forwardSpeed, STILL, type Drive } from './drive';

/** The Accelerate button held. */
export const GAS: FootIntent = { ...STILL, gas: true };

/**
 * The button feathered to hold about `speed` m/s: what a driver does to go
 * slower than flat out, now that no half throttle does it for them.
 */
export const crawl = (d: Pick<Drive, 'vx' | 'vz' | 'heading'>, speed: number): FootIntent =>
	forwardSpeed(d) < speed ? GAS : STILL;
