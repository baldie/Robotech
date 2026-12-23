// What sharedCars.test.ts and sharedCars.sweep.test.ts share (#2713).
import { carPages, quietCity } from './carPages.checks';

export const rules = quietCity();
export const kit = rules.drive!;
export const pages = carPages(rules);
