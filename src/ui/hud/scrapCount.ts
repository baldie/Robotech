/**
 * How much scrap the pilot has (#3438): a small bolt and a number under the
 * Cyclone's tank, on foot and riding. It has no limit, so it is a number and not a
 * bar. The look is a ui guess (Taste.md), not yet seen by David.
 */

/** What a pickup says: "+2 Scrap", in the pickup word's capitals. */
export const gotWord = (n: number): string => `+${n} Scrap`;

export interface ScrapCount {
	readonly el: HTMLElement;
	/** `have` of it; null hides it. */
	update(have: number | null): void;
}

export function createScrapCount(
	doc: Pick<Document, 'createElement'>,
	parent: HTMLElement
): ScrapCount {
	const el = doc.createElement('div');
	el.className = 'scrap';
	el.hidden = true;
	const icon = doc.createElement('span');
	icon.className = 'nut';
	icon.setAttribute('aria-hidden', 'true');
	const label = doc.createElement('span');
	label.className = 'label';
	label.textContent = 'Scrap';
	const count = doc.createElement('b');
	el.append(icon, label, count);
	let said: number | null = null;
	return {
		el,
		update(have) {
			if (have !== null && !el.parentElement) parent.append(el);
			if (have === said) return;
			said = have;
			el.hidden = have === null;
			if (have !== null) count.textContent = String(have);
		}
	};
}
