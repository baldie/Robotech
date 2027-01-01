/**
 * The Cyclone armour's panels opening for its missiles (#4088): David's own
 * `earth_battloid_pods`, his pick for this moment. The same file warns of a Royal
 * Command Battloid's missiles (#3956, ./invidMoments), so here it plays a little
 * higher and lighter, and the two are never taken for each other. The file is as
 * he made it: only how it is played differs.
 *
 * Engine-free; src/ui/armourPodsAudio plays it. How much higher and lighter is a
 * guess (taste:audio), not yet heard by him.
 */
import { INVID_MOMENT_CLIPS } from './invidMoments';

export const ARMOUR_PODS = {
	clip: 'earth_battloid_pods',
	/** How much faster, and so higher, it plays: about four semitones. */
	rate: 1.26,
	/** Loudness at the ear (LUFS): the Battloid's is -21 near by. */
	lufs: -25,
	/** Its ends (s), so neither clicks. */
	fadeInS: 0.002,
	fadeOutS: 0.04
} as const;

/** Linear gain that plays it at `ARMOUR_PODS.lufs`. */
export const armourPodsGain = (): number =>
	10 ** ((ARMOUR_PODS.lufs - INVID_MOMENT_CLIPS[ARMOUR_PODS.clip].lufs) / 20);
