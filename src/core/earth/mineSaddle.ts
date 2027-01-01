import type { Run, RunRules } from '../run';

/** Stub (#4017): the switch, always off. */
export const pickMineRide = (_search: string): boolean => false;

/** Stub (#4017): whether the rider could drop the mine in hand now. */
export const mineRideNow = (_run: Run, _rules: RunRules): boolean => false;
