/**
 * The page into a shared world (#2434): its rules from the world's
 * own data on the city this page built, and the client that plays in it
 * (core/net/mp/sharedClient). Its own chunk, fetched only on joining one.
 */
import type { MpClient } from '../../core/net/mp/client';
import { coopRules, worldData } from '../../core/net/mp/hostedWorld';
import {
	createSharedClient,
	type SharedClient,
	type SharedClientOptions
} from '../../core/net/mp/sharedClient';
import { buildSpaceRules, type CityRulesData, type GuardianCode } from '../../core/net/rules';
import type { RunRules } from '../../core/run';

export { worldCitySearch } from '../../core/net/mp/hostedWorld';
export { createDowned, type Downed } from './downed';
export { worldMenu } from './worldMenu';

/** Says the page is here, and what it has, while it steps nothing: a hidden tab, a load. */
const KEEP_ALIVE_MS = 1000;
/** From the join on: a city takes longer to build than the room waits for a page that says nothing. */
export function stayHere(mp: MpClient): void {
	setInterval(() => mp.keepAlive(), KEEP_ALIVE_MS);
}

/**
 * With no word from the world in this many seconds the page was free to hear it,
 * it is not coming. Counted in beats: a page still building, deaf for as long
 * as that takes, has had no chance to.
 */
const WAIT_BEATS = 15;

export interface SharedWorld {
	readonly client: SharedClient;
	readonly rules: RunRules;
}

/** What the page has of the city (render/city/biome). */
interface City {
	rules(data: CityRulesData, code: GuardianCode | null, base: RunRules): RunRules;
}

export async function openSharedWorld(
	mp: MpClient,
	seed: number,
	city: City,
	code: GuardianCode | null,
	page: Pick<SharedClientOptions, 'screen' | 'entered'>
): Promise<SharedWorld> {
	if (!code) throw new Error('a shared world needs Guardian');
	// With the waves or without, as the room's welcome said (#3030).
	const data = worldData(seed, mp.waves);
	const rules = coopRules(
		city.rules(data, code, buildSpaceRules({ ...data, world: 'space' }, code))
	);
	const client = createSharedClient(mp, { rules, ...page });
	let beats = 0;
	let beat: ReturnType<typeof setInterval> | undefined;
	const silence = new Promise<never>((_, fail) => {
		beat = setInterval(() => {
			if (++beats >= WAIT_BEATS) fail(new Error('the shared world did not answer'));
		}, 1000);
	});
	try {
		await Promise.race([client.ready, silence]);
	} finally {
		clearInterval(beat);
	}
	return { client, rules };
}
