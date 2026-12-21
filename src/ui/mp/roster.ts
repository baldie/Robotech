/**
 * The roster in the pause menu (multiplayer phase 3, slice 3, #2241; spec
 * section 7.3): everyone in the world, a row each with their colour dot and
 * name, and a Mute button that toggles to Unmute. Your own row has no button.
 * Mute is local: the page's client keeps it (core/net/mp/client `mute`).
 * Everything is set as text.
 */
import type { RosterEntry, SeatId } from '../../core/net/mp/messages';

/** STUB (#2241, test first). */
export function drawRoster(
	_list: HTMLElement,
	_entries: readonly RosterEntry[],
	_you: SeatId | null,
	_muted: ReadonlySet<SeatId>,
	_toggle: (id: SeatId) => void
): void {}
