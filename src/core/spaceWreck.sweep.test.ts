// The slower cases of spaceWreck.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { add, scale } from './math';
import { autopilotRoute, defaultAutopilotTuning, inBreachCone } from './mission/autopilot';
import { lookRotation } from './mission/sequencer';
import { breach, C, N, U, SIDE, FIGHTER, at, toSegment, pieces } from './spaceWreck.checks';

describe('the breach’s wreckage (#2456)', () => {
	it('keeps every route the autopilot can take clear, whenever it is flown', () => {
		expect(pieces.length).toBeGreaterThan(0);
		const T = defaultAutopilotTuning;
		const tan = Math.tan((T.halfAngle * Math.PI) / 180);
		// The whole span a piece crosses, so no moment of the burst is left out.
		const spans = pieces.map((p) => ({ a: at(p, 0), b: at(p, 1e9), r: p.radius + FIGHTER }));
		let flown = 0;
		let worst = Infinity;
		for (const out of [5, 15, 40, 80, 150, 250, 350, 450, 520, 599])
			for (const share of [0, 0.6, 0.99])
				for (let turn = 0; turn < 8; turn++)
					for (const nose of [0, 40, 64.9])
						for (let lean = 0; lean < 4; lean++) {
							const round = (turn * Math.PI) / 4;
							const across = share * (T.apex + out * tan);
							const off = add(scale(SIDE, Math.cos(round)), scale(U, Math.sin(round)));
							const position = add(add(C, scale(N, out)), scale(off, across));
							const a = (nose * Math.PI) / 180;
							const l = round + (lean * Math.PI) / 2;
							const to = add(scale(SIDE, Math.cos(l)), scale(U, Math.sin(l)));
							const forward = add(scale(N, -Math.cos(a)), scale(to, Math.sin(a)));
							const craft = { position, orientation: lookRotation(forward), speed: 200 };
							if (!inBreachCone(craft, breach, T)) continue;
							flown++;
							const { samples } = autopilotRoute(craft, breach, T);
							for (let i = 0; i < samples.length; i += 3)
								for (const s of spans)
									worst = Math.min(worst, toSegment(samples[i]!, s.a, s.b) - s.r);
						}
		expect(flown).toBeGreaterThan(300);
		expect(worst).toBeGreaterThan(0);
	});
});
