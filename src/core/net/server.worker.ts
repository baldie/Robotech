/**
 * The local server's Web Worker (#835 slice 2, Decision 0019): the one
 * authoritative sim off the page's thread. It loads only `src/core`, never
 * Babylon or the page (`server.worker.test.ts` walks its imports to prove it),
 * so a phone pays for no engine twice.
 *
 * It builds the space run's or the city's rules from the client's `world` data
 * (core/net/rules, slices 3 and 4) and each new run from a `start`
 * (core/net/start). Started only by `?netpipe=worker` (#2432, src/ui/netWorker),
 * whose client predicts and does not wait; single player steps through the
 * same-thread loopback otherwise (core/net/transport).
 */
import { citySim, type CityPlan, type CitySim } from '../city/simCity';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as foot from '../onfoot';
import { buildCityRules } from './cityRules';
import { servePort, type Port } from './port';
import type { CityRulesData } from './rules';
import { createLocalServer } from './server';
import { cityKey } from './worldMessage';

/** The last city built: a replay goes back to the same one. The page lays it out and sends its
 * plan (#2768), once a city (core/net/worldMessage); without one it is laid out here, most of a second. */
let built: { readonly key: string; readonly sim: CitySim } | null = null;
function simOf(data: CityRulesData, plan: CityPlan | undefined): CitySim {
	const { search, seed, lowPower, graze } = data;
	const key = cityKey(data);
	if (built?.key !== key) built = { key, sim: citySim(search, seed, { lowPower, graze }, plan) };
	return built.sim;
}

servePort(
	self as unknown as Port,
	createLocalServer({
		// On foot's code (#222) with Guardian's (#835 slice 6): the pilot walks the server's city too.
		guardian: { core: { stepGuardian }, view: { gunAim }, foot },
		city: (data, code, sent) => buildCityRules(data, code, { sim: simOf(data, sent?.plan) })
	})
);

// The page waits for this (src/ui/netWorker `whenReady`): a server that would not load never says it.
self.postMessage({ kind: 'ready' });
