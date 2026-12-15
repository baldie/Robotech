/**
 * The repair kit on screen while the pilot carries it (#620). David: "When
 * you have a repair kit in your inventory, it should appear as an icon
 * similar to minmei's disc. And you can only have 1 at a time."
 *
 * So it is made the way Minmei's disc is (ui/hud/discMark, #548, #555): a flat
 * drawing of the pickup itself (render/city/depotView's toolkit: the red
 * steel box with the dark grey handle over its lid, in their own colours),
 * with REPAIR KIT beside it. It shares the disc's row, just above the
 * instruments' panel on its left edge: the disc first, the kit after it, or
 * the kit alone in the disc's spot. On screen from the moment the kit is taken
 * from a depot's rack until the hold spends it. It is the pilot's, so it stays
 * on foot and in the cockpit; the run's end hides it, and a spare Veritech
 * (#451) comes up without a kit (core/depot/repair `spareRepair`), so without
 * the mark. One at a time is the rules' (core/depot/repair `repairOffer`): a
 * rack offers nothing while one is carried, and the mark is the reason why.
 *
 * Only with Repair (standard since #605 A). `?kithud=off` is the
 * kill switch; `?kitshow=1` shows it without a kit, for a capture. The markup
 * is index.html #kit, the place style.css #carried, the look ui/theme.css.
 */

/** What a player reads: "repair kit", never "toolkit" (#620). */
export const KIT_NAME = 'Repair kit';

/** False for `?kithud=off`, the kill switch. */
export function pickKitHud(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('kithud')?.trim().toLowerCase() !== 'off';
}

/** `?kitshow=1`: the mark on screen without a kit, for a capture. */
export function kitForced(search: string): boolean {
	return new URLSearchParams(search).get('kitshow')?.trim() === '1';
}

/**
 * Whether the mark is on screen: a kit in the pilot's hand (`carried`, the
 * run's `repair.toolkit`), while the run goes on. On foot or in the machine
 * makes no difference.
 */
export function kitShown(
	carried: boolean | null | undefined,
	{ ended = false, forced = false }: { ended?: boolean; forced?: boolean } = {}
): boolean {
	if (ended) return false;
	return forced || carried === true;
}
