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
	/** What opens the throttle, for the reason a check failed. */
	lever: string;
}

/** Flies the craft; returns why the flight is broken, or null. */
export async function checkFlight(helm: Helm): Promise<string | null> {
	// The readout comes from the flight step, so a frozen one means the
	// simulation stopped taking input even if frames still render.
	const before = await helm.speed();
	const flight = await helm.fly();
	if (!flight.ok) return `Rendering stalled in flight: ${describeProgress(flight)}`;
	if ((await helm.throttle()) === '50%') return `${helm.lever} did not move the throttle off 50%`;
	if ((await helm.speed()) === before)
		return `Speed stayed at ${before} m/s with the throttle open: the flight step is not running`;
	return null;
}
