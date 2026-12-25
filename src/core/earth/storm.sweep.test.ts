// The storm from every side, at every speed and slant (#2899): what storm.test.ts samples.
import { expect, it } from 'vitest';
import { outwards } from './land';
import { STORM } from './storm';
import { afoot, rideOut, riding, stick, stormRules } from './storm.checks';

const rules = stormRules();

it('lets no rider or walker past, whatever way they come at it and whatever they press', () => {
	for (let k = 0; k < 24; k++) {
		const a = ((k + 0.37) / 24) * Math.PI * 2;
		let r = 0;
		while (outwards(Math.sin(a) * r, Math.cos(a) * r) < STORM.blind + 4) r += 0.5;
		const at = { x: Math.sin(a) * r, z: Math.cos(a) * r };
		for (const slant of [-1.4, -0.7, 0, 0.7, 1.4, Math.PI])
			for (const speed of [0, 20, 55.6, 90])
				for (const [f, s] of [
					[1, 0],
					[1, 1],
					[1, -1],
					[-1, 0]
				] as const) {
					const what = `${k}: ${slant} rad, ${speed} m/s, ${f}/${s}`;
					rideOut(
						riding(rules, at.x, at.z, a + slant, speed),
						() => stick(f, s, true),
						rules,
						150,
						what
					);
				}
		for (const slant of [0, 1.2, Math.PI])
			for (const [f, s] of [
				[1, 0],
				[0, 1],
				[-1, -1]
			] as const)
				rideOut(
					afoot(rules, at.x, at.z, a + slant),
					() => stick(f, s, true),
					rules,
					240,
					`${k} on foot: ${slant} rad, ${f}/${s}`
				);
	}
	expect(true).toBe(true);
}, 300_000);
