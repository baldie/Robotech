/**
 * The foes of a shared world between two words of the room (#3030).
 */
import type { View } from '../view';

/** The most ticks a foe goes on without a word. */
export const GLIDE_MOST = 6;

export function glided(view: View, _ticks: number): View {
	return view;
}
