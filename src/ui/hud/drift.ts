/** Stub (#2432). */
import type { Drift } from '../../core/net/predict';

export function driftLine(_drift: Pick<Drift, 'desyncs' | 'worst'>): string {
	return '';
}
