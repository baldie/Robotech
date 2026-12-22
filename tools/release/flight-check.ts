// The boot check's flight leg, judged apart from Playwright so tests can fly it
// with a stand-in craft (#2645).
import type { IntroProgress } from './intro-wait.ts';
import { describeProgress } from './frames.ts';

type Flown = IntroProgress & { ok: boolean };

/** The controls and readouts the check flies by, on a page or in a test. */
export interface Helm {
	/** `#speed` and `#throttle`, as the player reads them. */
	speed(): Promise<string | null>;
	throttle(): Promise<string | null>;
	/** Opens the throttle and holds a left turn for the whole flight. */
	fly(): Promise<Flown>;
	/** Eases the throttle back from full. */
	easeOff(): Promise<void>;
	/** Flies on until `arrived`, or until a craft that answers would have; not ok when frames stop. */
	until(arrived: () => Promise<boolean>): Promise<Flown>;
	/** What opens the throttle, for the reason a check failed. */
	lever: string;
}

/** Flies the craft; returns why the flight is broken, or null. */
export async function checkFlight(helm: Helm): Promise<string | null> {
	const flight = await helm.fly();
	if (!flight.ok) return `Rendering stalled in flight: ${describeProgress(flight)}`;
	if ((await helm.throttle()) === '50%') return `${helm.lever} did not move the throttle off 50%`;

	// The readout comes from the flight step, so one that never moves means the
	// simulation stopped taking input even if frames still render. The craft may
	// reach its top speed before the throttle opens (#2645), so opening it proves
	// nothing: ease it off, and the speed must fall.
	const full = Number(await helm.speed());
	await helm.easeOff();
	let fell = false;
	const eased = await helm.until(async () => (fell = Number(await helm.speed()) < full));
	if (!eased.ok) return `Rendering stalled with the throttle eased off: ${describeProgress(eased)}`;
	if (!fell)
		return `Speed stayed at ${full} m/s with the throttle eased off: the flight step is not running`;
	return null;
}
