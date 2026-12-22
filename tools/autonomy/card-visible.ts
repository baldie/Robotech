// A visual decision card must be visible before David is asked (#1445): its
// body links an image on `decision-media`, or names an Experimental toggle
// (an `EXPERIMENTS` label) he can open in the menu. The image must render
// (#1724): embedded with `![…](…)` and ending in an image extension.

/** True when the card is an open taste card David cannot yet see. Pure. */
export function cardNotVisible(
	card: { labels: readonly string[]; body: string },
	experimentLabels: readonly string[]
): boolean {
	if (!card.labels.includes('decision')) return false;
	if (!card.labels.some((l) => l.startsWith('taste:'))) return false;
	if (embedsMediaImage(card.body)) return false;
	return !experimentLabels.some((l) => l.length > 0 && card.body.includes(l));
}

/** True when the body embeds (`![…](url)`) a `decision-media` URL ending in an image extension. */
export function embedsMediaImage(body: string): boolean {
	return /!\[[^\]]*\]\(\s*<?[^)\s>]*decision-media[^)\s>]*\.(?:png|jpe?g|gif|webp)(?:\?[^)\s>]*)?>?\s*\)/i.test(
		body
	);
}
