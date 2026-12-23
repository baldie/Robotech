// Observe a fight without changing the policy or its random stream.
export interface Sample {
	ms: number;
	x: number;
	z: number;
	sees: boolean;
	winding: boolean;
	fired: boolean;
	retreat: boolean;
	seeking: boolean;
}
export function watch() {
	const history: Sample[] = [];
	let check = 0;
	return (s: Sample) => {
		if (s.fired || s.retreat || s.ms - (history.at(-1)?.ms ?? s.ms) > 100) {
			history.length = 0;
		}
		if (s.fired || s.retreat) return;
		history.push(s);
		if (s.ms < check) return;
		check = s.ms + 500;
		while (history.length > 1 && history[1]!.ms <= s.ms - 10000) history.shift();
		const start = history[0]!;
		if (s.ms - start.ms < 10000) return;
		let saw = false,
			winding = false,
			empty = 0,
			turns = 0;
		let anchor = start,
			dx = 0,
			dz = 0,
			radius = 0;
		for (const p of history) {
			if (saw && !p.sees) {
				if (winding) empty++;
				winding = false;
			}
			saw = p.sees;
			winding ||= p.sees && p.winding;
			radius = Math.max(radius, Math.hypot(p.x - start.x, p.z - start.z));
			const x = p.x - anchor.x,
				z = p.z - anchor.z;
			// Ignore sub-metre noise. Count actual reversals, not steering through a bend.
			if (Math.hypot(x, z) >= 1) {
				if (x * dx + z * dz < -0.7 * Math.hypot(x, z) * Math.hypot(dx, dz)) turns++;
				dx = x;
				dz = z;
				anchor = p;
			}
		}
		const reason =
			radius < 12 && empty >= 4 && turns >= 4
				? 'empty peeks'
				: radius < 8 && turns >= 8 && history.some((p) => p.seeking || p.winding)
					? 'shuttle'
					: radius < 0.5 && history.every((p) => p.seeking)
						? 'stationary search'
						: null;
		if (reason)
			return {
				reason,
				fromMs: Math.round(start.ms),
				toMs: Math.round(s.ms),
				empty,
				turns,
				x: Math.round(s.x),
				z: Math.round(s.z)
			};
	};
}
