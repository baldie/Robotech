import { describe } from 'vitest';
import { cityLayout } from './layout';
import { pickupChecks, pickupSample, spotsNearChecks } from './protoculture.checks';

// Every 24th building of city 1 and every 8th that holds protoculture (#439):
// the sweep behind protoculture.test.ts's smaller sample (#472). Slow, so not in
// ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
const city = cityLayout(1);

describe('pickups, the larger sample of the city', () => {
	pickupChecks({ city, ids: pickupSample(city, 24, 8), minHolding: 15, offices: 3, revisits: 20 });
});

spotsNearChecks(city, [12, 150]);
