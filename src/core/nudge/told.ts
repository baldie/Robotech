/**
 * Which lines this device needs no greeting from (#3829): it has done what they
 * ask, once, with Mission text on. The page keeps them and says them at a run's
 * start (`RunStart.told`); core decides what that means (`?missiontext=first`).
 */
import { isLineId, type LineId } from './lines';

export const TOLD_KEY = 'robotech.told';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What is stored. A missing, blocked or corrupt store reads as nothing done. */
export function loadTold(store: Store | null | undefined): readonly LineId[] {
	try {
		const parsed: unknown = JSON.parse(store?.getItem(TOLD_KEY) ?? '[]');
		return Array.isArray(parsed) ? parsed.filter(isLineId) : [];
	} catch {
		// Private mode or a hand-edited value: nothing done.
		return [];
	}
}

/** Adds one. Never throws: a store that refuses just forgets. */
export function saveTold(store: Store | null | undefined, id: LineId): void {
	const told = loadTold(store);
	if (told.includes(id)) return;
	try {
		store?.setItem(TOLD_KEY, JSON.stringify([...told, id]));
	} catch {
		// It greets again next visit.
	}
}
