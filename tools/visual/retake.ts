// One fresh try for a shot whose only trouble is a slow load (#3898).
//
// The capture waits a bounded time for each load (capture.ts `late`). On a slow
// runner one can run out though the picture is right, and that used to turn a
// whole merge batch red. Such a shot is taken once more, in a fresh page. A
// second timeout stays red, and nothing else is ever tried again: a picture
// that differs or any other console error is what the check is for.
import { unexpectedErrors } from '../release/console.ts';
import type { Captured } from './capture.ts';

/** The parts of a capture the decision reads. */
export type Taken = Pick<Captured, 'errors' | 'unsettled' | 'layout'>;

/** Whether loads that ran out of time are all that is wrong with a shot. */
export function onlyLate(taken: Taken, pictureFine: boolean): boolean {
	// Each load that ran out is one error of its own: any more is something else.
	const others = unexpectedErrors(taken.errors).length - taken.unsettled.length;
	return pictureFine && taken.unsettled.length > 0 && others === 0 && taken.layout.length === 0;
}

/**
 * Takes a shot, and once more if a slow load was its only trouble: the last
 * capture is the one that counts. `onRetry` hears which loads ran out before
 * the second try starts, so the report names it even if that try throws.
 */
export async function takeShot<T extends Taken>(
	take: () => Promise<T>,
	pictureFine: (taken: T) => boolean | Promise<boolean>,
	onRetry: (loads: string[]) => void
): Promise<T> {
	const first = await take();
	if (!onlyLate(first, await pictureFine(first))) return first;
	onRetry(first.unsettled);
	return take();
}

/** The report's line naming every retried shot, or null when there was none. */
export function retriedReport(
	retried: readonly { name: string; loads: string[] }[]
): string | null {
	if (retried.length === 0) return null;
	const names = retried.map(({ name, loads }) => `${name} (${loads.join(', ')})`);
	return `retried after a slow load: ${names.join('; ')}`;
}
