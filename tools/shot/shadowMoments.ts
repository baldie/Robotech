// The moments the shadow check (#1650, tools/shot/shadows.ts) audits, and its
// report. Each is a shot scenario (scenarios.ts); together they put on screen
// the city's streets and props, the planted beacon and the Destroid, the
// pilot on foot, a driven car, the U.N. Spacy hangar, a falling building and
// free flight.

export const SHADOW_MOMENTS: readonly string[] = [
	// David's example: the deployed beacon, with the Destroid and marked pods.
	'destroid-volley',
	'veritech-radar',
	'exhaust-car',
	'hangar-out',
	// A building sinking as it falls: its hull gone, its body casts.
	'ruin-falling',
	'spawn'
];

export interface Finding {
	readonly mesh: string;
	readonly view: string;
}

/** One line per uncast mesh, then the rule; empty when every moment passed. */
export function shadowReport(found: Readonly<Record<string, readonly Finding[]>>): string[] {
	const by = new Map<string, { view: string; moments: string[] }>();
	for (const [moment, list] of Object.entries(found))
		for (const f of list) {
			const entry = by.get(f.mesh) ?? { view: f.view, moments: [] };
			if (!entry.moments.includes(moment)) entry.moments.push(moment);
			by.set(f.mesh, entry);
		}
	if (!by.size) return [];
	const lines = [...by].map(
		([mesh, { view, moments }]) => `uncast: "${mesh}" (view ${view}) in ${moments.join(', ')}`
	);
	lines.push(
		`${by.size} meshes neither cast a shadow nor say why not: cast them, or noShadow(meshes, reason) (src/render/shadowPolicy.ts)`
	);
	return lines;
}
