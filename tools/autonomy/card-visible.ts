// A visual decision card must be visible before David is asked (#1445): its
// body links an image on `decision-media`, or names an Experimental toggle
// (an `EXPERIMENTS` label) he can open in the menu.

/** True when the card is an open taste card David cannot yet see. Pure. */
export function cardNotVisible(
	card: { labels: readonly string[]; body: string },
	experimentLabels: readonly string[]
): boolean {
	if (!card.labels.includes('decision')) return false;
	if (!card.labels.some((l) => l.startsWith('taste:'))) return false;
	if (/decision-media/.test(card.body)) return false;
	return !experimentLabels.some((l) => l.length > 0 && card.body.includes(l));
}
