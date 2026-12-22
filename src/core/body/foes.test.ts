// The one foe list (#971 S4): where every live foe stands (#1181).
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { createArrival } from '../arrival/arrival';
import { cityLayout } from '../city/layout';
import { createLead, type Lead } from '../guide/lead';
import { boulevardZ, leadRoute } from '../guide/route';
import type { Role } from '../waves/waves';
import { foeSpots } from './foes';

const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const base = createLead(
	leadRoute(breach, boulevardZ(layout, breach)),
	createArrival(breach, 150).arrival
);
const at = (x: number, role?: Role, down = false): Lead => ({
	...base,
	position: { x, y: 9, z: 0 },
	...(role ? { role } : {}),
	health: down ? { ...base.health, left: 0 } : base.health
});

describe('foeSpots (#1181)', () => {
	it('lists the lead and every escort of every role, and no foe that is down or not yet come', () => {
		const run = {
			lead: at(1),
			waves: {
				escorts: [at(2, 'tactical'), at(3, 'officer'), at(4, 'boss'), at(5, 'tactical', true)]
			}
		};
		expect(foeSpots(run).map((p) => p.x)).toEqual([1, 2, 3, 4]);
		expect(
			foeSpots({ lead: null, waves: { escorts: [at(6, 'officer')] } }).map((p) => p.x)
		).toEqual([6]);
		expect(foeSpots({ lead: null })).toEqual([]);
	});
});
