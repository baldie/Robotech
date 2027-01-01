/** The Alpha Fighter's part of `stepRun` (#4473). Stubs, for the tests to fail on. */
import type { Run, RunRules } from '../run';
import type { AlphaFlight } from './alphaFlight';
import type { Pulse } from './feel';

/** Whether the pilot is in it. */
export const inAlpha = (run: Run): run is Run & { readonly alphaFlight: AlphaFlight } =>
	!!run.alphaFlight && !run.foot;

export const ALPHA_FLIGHT_CODE = {
	inAlpha,
	/** Whether the Use would get the pilot into it now. */
	boards: (_run: Run, _rules: RunRules): boolean => false,
	/** Seconds left to turn back in; null where it is not too far out. */
	backIn: (_run: Run): number | null => null,
	/** What the Invid feel of it. */
	pulses: (_run: Run): readonly Pulse[] => [],
	/** How full its tank is, 0 to 1, for whoever is in it. */
	fuelOf: (_run: Run): number | null => null
} as const;
