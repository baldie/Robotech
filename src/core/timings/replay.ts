/**
 * The link that plays a run of a session again (Mach on #3864): his options,
 * the city's seed and the supply seed. For Mach's tools; the game loads none of
 * it. The city, the supplies, the spare's bay and the raids come out as his
 * did; what he did in it is not recorded.
 */
import { SEED_WORDS, type Place, type SupplyAt, type TimingsPart } from './part';

/** `at` is the stretch or the freeze to go back to. Null where the seeds were not sent: a shared world, space, an old part. */
export function replayLink(
	part: TimingsPart,
	at: { readonly place: Place; readonly supply?: SupplyAt | null }
): string | null {
	if (part.seed === null || !at.supply) return null;
	const words = part.options.filter(
		(o) => !SEED_WORDS.includes(o.split('=')[0]!) && !o.endsWith('=hidden')
	);
	// Continued to from the city: the page's link never said so.
	if (at.place === 'earth' && !words.some((o) => o.startsWith('biome=')))
		words.push('biome=earth', 'at=opening');
	words.push(`cityseed=${part.seed}`, `supplyseed=${at.supply.seed}`);
	if (at.supply.draw) words.push(`supplydraw=${at.supply.draw}`);
	return `?${words.join('&')}`;
}
