/**
 * The hand blaster's sight (#2896): its shots in a ring round the
 * dot in the middle of the screen (`#sight`), so where it points and how hot it is are
 * read in one place, with no bar and no word. A shot fired goes dark and comes
 * back as it cools; overheated, the ring turns red until it is whole again.
 * A ui guess (Taste.md), not yet seen by David. Written only on a change.
 */
import { litTicks, type GunMeter } from '../../core/meters/meters';

const SVG = 'http://www.w3.org/2000/svg';
/** The ring's radius and each shot's share of its slice, in the 48-wide box. */
const RING = { r: 15, share: 0.62 } as const;

/** The arc of shot `i` of `n`, from the top round. */
export function pipPath(i: number, n: number): string {
	const slice = (2 * Math.PI) / n;
	const mid = i * slice - Math.PI / 2 + slice / 2;
	const at = (a: number) =>
		`${(24 + RING.r * Math.cos(a)).toFixed(2)} ${(24 + RING.r * Math.sin(a)).toFixed(2)}`;
	const half = (slice * RING.share) / 2;
	return `M${at(mid - half)}A${RING.r} ${RING.r} 0 0 1 ${at(mid + half)}`;
}

export interface BlasterSight {
	/** `heat`: the blaster's charge; null hides the sight. */
	update(heat: GunMeter | null): void;
}

export function createBlasterSight(doc: Document, parent: Element): BlasterSight {
	const root = doc.createElement('div');
	root.id = 'blaster-sight';
	root.setAttribute('aria-hidden', 'true');
	root.hidden = true;
	const svg = doc.createElementNS(SVG, 'svg');
	svg.setAttribute('viewBox', '0 0 48 48');
	root.append(svg);
	parent.append(root);
	let pips: SVGElement[] = [];
	let said = '';

	function lay(max: number) {
		pips = Array.from({ length: max }, (_, i) => {
			const pip = doc.createElementNS(SVG, 'path');
			pip.setAttribute('d', pipPath(i, max));
			return pip;
		});
		// Each shot's ink under it, so the ring reads over sand and sky alike.
		const ink = pips.map((pip) => {
			const under = pip.cloneNode() as SVGElement;
			under.setAttribute('class', 'ink');
			return under;
		});
		svg.replaceChildren(...ink, ...pips);
	}

	return {
		update(heat) {
			if (root.hidden === !!heat) root.hidden = !heat;
			if (!heat) return;
			const lit = litTicks(heat.gun);
			const now = `${heat.gun.max}:${lit}:${!!heat.gunLocked}`;
			if (now === said) return;
			said = now;
			if (pips.length !== heat.gun.max) lay(heat.gun.max);
			pips.forEach((pip, i) => pip.setAttribute('class', i < lit ? 'on' : ''));
			root.classList.toggle('hot', !!heat.gunLocked);
		}
	};
}
