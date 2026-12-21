/**
 * The chat field's hush (#2239, spec section 7.3): while the field is open,
 * game keys go to the field and the stick lets go. The page's `RunInput`
 * wrapped so `sampleInput` reads no hands from it: every press is still
 * drained from its device (a key pressed while typing never fires later) and
 * read as none, the stick's axes and buttons are let go, the throttle lever
 * stays where it was, and the page-only parts of the pilot's intent (a lift's
 * ride, a warp) pass untouched.
 *
 * Kept outside `core/net/mp/` so single player's boot chunk never loads
 * multiplayer code (#1559): with nothing open it is the input as it was.
 */
import type { RunInput } from '../run';

export function hushInput(source: RunInput, _hushed: () => boolean): RunInput {
	// Stub (#2239 test-first): the hush lands with its code.
	return source;
}
