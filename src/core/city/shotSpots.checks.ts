// What shotSpots.test.ts and shotSpots.sweep.test.ts share (#2713).
import { withDepots } from '../depot/depots';
import { macrossCity } from './levels';

export const city = withDepots(macrossCity(5));
