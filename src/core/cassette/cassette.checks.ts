// What cassette.test.ts and cassette.sweep.test.ts share (#2713).
import { createHealth } from '../combat/damage';
import type { Lead } from '../guide/lead';
import { lookRotation } from '../mission/sequencer';
import { STEP_MS } from '../loop';
import { type Vec3 } from '../math';
import { stepHeld } from './cassette';
import { OWN_DESK_TOP, type CassetteSites, type Shop } from './sites';

export const shop = (building: number, at: Vec3, out = { x: 0, z: 1 }): Shop => ({
	building,
	door: {
		a: [at.x - 1, at.z + 2],
		b: [at.x + 1, at.z + 2],
		out: [out.x, out.z],
		y0: at.y,
		y1: at.y + 2.4,
		shop: true,
		street: true
	},
	at,
	out,
	sign: 'RECORDS',
	top: OWN_DESK_TOP,
	yaw: Math.atan2(out.x, out.z)
});
export const sites: CassetteSites = {
	stores: [shop(3, { x: -400, y: 0, z: 0 })],
	stereos: [shop(9, { x: 300, y: 0, z: 0 })]
};
export const foe = (
	at: Vec3,
	facing: Vec3 = { x: 1, y: 0, z: 0 },
	over: Partial<Lead> = {}
): Lead => ({
	travelled: 0,
	position: at,
	before: at,
	orientation: lookRotation(facing),
	moving: true,
	health: createHealth('grunt'),
	...over
});
/** Held as long as a test's walk takes (#1969's rapture would wake it first). */
export const longHeld = (lead: Lead): Lead => ({
	...lead,
	transfix: { ...lead.transfix!, forMs: 1e9 }
});
export const run = (lead: Lead, ms: number) => {
	for (let t = 0; t < ms; t += STEP_MS) lead = stepHeld(lead, sites.stereos[0]!.at, STEP_MS);
	return lead;
};
