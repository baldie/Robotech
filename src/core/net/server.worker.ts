/**
 * The local server's Web Worker (#835 slice 2, Decision 0019): the one
 * authoritative sim off the page's thread. It loads only `src/core`, never
 * Babylon or the page (`server.worker.test.ts` walks its imports to prove it),
 * so a phone pays for no engine twice.
 *
 * Not started by the game yet: it builds the space run's or the city's rules
 * from the client's `world` data (core/net/rules, slices 3 and 4) and each new
 * run from a `start` (core/net/start), but the client still waits for each
 * step's reply (the plan's slice 2). Until then single player steps through
 * the same-thread loopback (core/net/transport).
 */
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as foot from '../onfoot';
import { buildCityRules } from './cityRules';
import { servePort, type Port } from './port';
import { createLocalServer } from './server';

servePort(
	self as unknown as Port,
	createLocalServer({
		// On foot's code (#222) with Guardian's (#835 slice 6): the pilot walks the server's city too.
		guardian: { core: { stepGuardian }, view: { gunAim }, foot },
		city: buildCityRules
	})
);
