/** A raid's foes fly in smoothly (#1471): typed stubs for the tests, filled in by the next commit. */
import type { Lead } from '../guide/lead';

export const FLIGHT = {
	turnRate: 1.6,
	accel: 170,
	bankMax: 0.4,
	hullClear: 12,
	moment: { ms: 1500 }
} as const;

export const flightSeed = (seed: number, wave: number) => ({ seed: (seed ^ wave) >>> 0 });

export const pickRaidFlight = (_search: string): 'smooth' | 'rigid' => 'smooth';

export const pickBossZoom = (_search: string): boolean => true;

export const bossMoment = (_lead: Lead | null | undefined): number | null => null;
