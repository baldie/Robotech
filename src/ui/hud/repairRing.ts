/**
 * The repair radial (#446): a plain ring that fills while the context button
 * is held beside the damaged Veritech with a toolkit, and stops where it is
 * when let go. A symbol, no words (#187). Shown only while the hold can
 * repair; its look is a `taste:ui` card once it has shipped.
 */
export interface RepairRing {
	/** `fill` 0 to 1 while the hold can repair, or null: hidden. */
	show(fill: number | null): void;
}

export function bindRepairRing(ring: SVGElement | null): RepairRing {
	const arc = ring?.querySelector<SVGElement>('.fill') ?? null;
	let shown: string | null = null;
	return {
		show(fill) {
			if (!ring) return;
			const said =
				fill === null ? null : (100 - Math.round(Math.min(1, Math.max(0, fill)) * 100)).toString();
			if (said === shown) return;
			shown = said;
			ring.toggleAttribute('hidden', said === null);
			if (said !== null) arc?.style.setProperty('stroke-dashoffset', said);
		}
	};
}
