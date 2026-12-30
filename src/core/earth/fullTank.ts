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
	if (!run.tank) return run;
	if (on) return keptFull({ ...run, fullTank: true });
	return run.fullTank ? { ...run, fullTank: false } : run;
}

/** `run` after a step: its tank full again while the switch is on, and an engine that had run dry running. */
export function keptFull(run: Run): Run {
	const { tank, drive: d } = run;
	if (!run.fullTank || !tank || (tank.level === tank.max && !d?.dry)) return run;
	const full: Run = { ...run, tank: { ...tank, level: tank.max } };
	if (!d?.dry) return full;
	const { dry, ...drive } = d;
	void dry;
	return { ...full, drive };
}

/** The device flag in localStorage: '1' while the switch is on. */
export const FULL_TANK_KEY = 'robotech.fulltank';

type Reads = Pick<Storage, 'getItem'>;
type Writes = Pick<Storage, 'setItem' | 'removeItem'>;

/** The stored pick on an unlocked device (#1597); off on any other, and by default. */
export function loadFullTank(store: Reads | null | undefined, unlocked: boolean): boolean {
	if (!unlocked) return false;
	try {
		return store?.getItem(FULL_TANK_KEY) === '1';
	} catch {
		return false;
	}
}

/** Never throws: a store that refuses just forgets, and the change holds for this visit. */
export function saveFullTank(store: Writes | null | undefined, on: boolean): void {
	try {
		if (on) store?.setItem(FULL_TANK_KEY, '1');
		else store?.removeItem(FULL_TANK_KEY);
	} catch {
		// Nothing to do.
	}
}
