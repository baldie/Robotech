import type { Place, SupplyAt, TimingsPart } from './part';

export function replayLink(
	part: TimingsPart,
	at: { readonly place: Place; readonly supply?: SupplyAt | null }
): string | null {
	void part;
	void at;
	return null;
}
