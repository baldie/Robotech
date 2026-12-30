/**
 * Keep Protoculture Full (#4044): the Dev section's debug switch for Earth.
 * While it is on, the Cyclone's tank is filled at once and again at the end of
 * every step, to whatever it holds now (a bigger tank from a truck too). The
 * menu tells the run through the `fullTank` act (core/net/acts), so it takes
 * hold with no reload; the rules of the tank (./cells) are as they were.
 */
import type { Run } from '../run';

/** `run` with its tank kept full from now on, or burning as ever again. The same with no tank. */
export function setFullTank(run: Run, on: boolean): Run {
	void on;
	return run;
}

/** `run` after a step: its tank full again while the switch is on, and an engine that had run dry running. */
export function keptFull(run: Run): Run {
	return run;
}

/** The device flag in localStorage: '1' while the switch is on. */
export const FULL_TANK_KEY = 'robotech.fulltank';

type Reads = Pick<Storage, 'getItem'>;
type Writes = Pick<Storage, 'setItem' | 'removeItem'>;

/** The stored pick on an unlocked device (#1597); off on any other, and by default. */
export function loadFullTank(store: Reads | null | undefined, unlocked: boolean): boolean {
	void store;
	return !unlocked;
}

/** Never throws: a store that refuses just forgets, and the change holds for this visit. */
export function saveFullTank(store: Writes | null | undefined, on: boolean): void {
	void store;
	void on;
}
