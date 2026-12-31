/** What of an Invid's mind a page is sent (#4065). Stub. */
import type { Expression } from './expression';

export interface Shows extends Expression {
	/** Ticks since it got to what it went to look at. Absent: it has not. */
	readonly there?: number;
}
