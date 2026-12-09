import { describe, expect, it } from 'vitest';
import { ARRIVAL, createArrival, stepArrival } from '../arrival/arrival';
import { ceilingBreach } from '../arrival/ceiling';
import { CITY, cityLayout } from '../city/layout';
import { TIERS } from '../combat/damage';
import type { FlightState } from '../flight/model';
import { length, sub, type Vec3 } from '../math';
import { pointAt, tangentAt } from '../mission/path';
import { lookRotation } from '../mission/sequencer';
import {
	LEAD,
	createLead,
	leadAlive,
	leadCalled,
	leadPace,
	onScent,
	pickScent,
	shootLead,
	stepLead,
	type Lead
} from './lead';
import { LEAD_ROUTE, boulevardZ, leadRoute } from './route';

const STEP = 1000 / 60;
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const boulevard = boulevardZ(layout, breach);
const route = leadRoute(breach, boulevard);
const gap = (a: Vec3, b: Vec3) => length(sub(a, b));

/** A player at `s` metres along the route, facing along it, at `speed`. */
const onRoute = (s: number, speed = 150): FlightState => ({
	position: pointAt(route, s),
	orientation: lookRotation(tangentAt(route, s)),
	speed
});

/** The arrival's descent to its end, with the lead stepped beside it. */
function descend() {
	let { arrival, craft } = createArrival(breach, 150);
	let lead = createLead(route, arrival);
	const leads: Lead[] = [lead];
	const crafts = [craft];
	while (arrival.phase === 'descent') {
		({ arrival, craft } = stepArrival(arrival, craft, STEP));
		lead = stepLead(lead, route, craft, arrival, STEP);
		leads.push(lead);
		crafts.push(craft);
	}
	return { arrival, craft, lead, leads, crafts };
}

describe('the lead route (#226)', () => {
	it('starts on the arrival route, above the ceiling, so the intruder comes through the same hole', () => {
		const { craft } = createArrival(breach, 150);
		expect(gap(pointAt(route, 0), craft.position)).toBeLessThan(1e-6);
		expect(pointAt(route, 0).y).toBeGreaterThan(CITY.ceiling);
	});

	it('runs down the boulevard to the window wall, under the ceiling, over the gantries', () => {
		const end = pointAt(route, route.total);
		expect(end.x).toBeGreaterThan(CITY.x1 - CITY.esplanade);
		expect(end.x).toBeLessThan(CITY.x1);
		expect(end.z).toBeCloseTo(boulevard, 6);
		// Past the arrival, it keeps to the boulevard's line, gliding down gently:
		// under 12 degrees, so it stays in view of a player flying level behind it.
		let last = pointAt(route, ARRIVAL.length);
		for (let s = ARRIVAL.length + 20; s < route.total; s += 20) {
			const p = pointAt(route, s);
			expect(Math.abs(p.z - boulevard)).toBeLessThan(1);
			expect(p.y).toBeLessThan(CITY.ceiling - 100);
			expect(p.y).toBeGreaterThan(30);
			const drop = last.y - p.y;
			expect(drop / Math.hypot(p.x - last.x, drop)).toBeLessThan(Math.sin((12 * Math.PI) / 180));
			last = p;
		}
		// Down into the canyon by the end of the blocks.
		expect(pointAt(route, route.total - 150).y).toBeLessThan(LEAD_ROUTE.cruise + 15);
	});

	it('never goes back on itself or through the floor', () => {
		let last = -Infinity;
		for (let s = 0; s <= route.total; s += 10) {
			const p = pointAt(route, s);
			expect(p.x).toBeGreaterThan(last - 1e-6);
			expect(p.y).toBeGreaterThan(20);
			last = p.x;
		}
	});
});

describe('the intruder leading the way in (#226)', () => {
	it('is ahead of the player all the way down, on their line', () => {
		const { leads, crafts } = descend();
		leads.forEach((lead, i) => {
			const d = gap(lead.position, crafts[i]!.position);
			expect(d).toBeGreaterThan(LEAD.ahead * 0.8);
			expect(d).toBeLessThan(LEAD.ahead * 1.05);
		});
	});

	it('keeps ahead of a player who follows it, and never strands them', () => {
		let { arrival, lead } = descend();
		let s: number = ARRIVAL.length;
		for (let t = 0; t < 30_000; t += STEP) {
			s = Math.min(s + (180 * STEP) / 1000, route.total);
			arrival = stepArrival(arrival, onRoute(s), STEP).arrival;
			lead = stepLead(lead, route, onRoute(s), arrival, STEP);
			if (lead.travelled < route.total - 1) {
				expect(lead.travelled).toBeGreaterThan(s);
				expect(gap(lead.position, onRoute(s).position)).toBeLessThan(LEAD.wait + 1);
			}
		}
		// A follower never hears a call.
		expect(lead.calls).toBe(0);
		// And it reached the glass, where it waits.
		expect(lead.travelled).toBeCloseTo(route.total, 6);
	});

	it('waits for a player who stops, within reach', () => {
		const start = descend();
		let { arrival, lead } = start;
		const { craft } = start;
		const still = { ...craft };
		for (let t = 0; t < 20_000; t += STEP) {
			arrival = stepArrival(arrival, still, STEP).arrival;
			lead = stepLead(lead, route, still, arrival, STEP);
		}
		const d = gap(lead.position, still.position);
		expect(d).toBeLessThanOrEqual(LEAD.wait + 1);
		expect(d).toBeGreaterThan(LEAD.near);
		expect(lead.moving).toBe(false);
	});

	it('calls a player who has turned away, every few seconds, and not before', () => {
		const start = descend();
		let { arrival, lead } = start;
		const { craft } = start;
		// Turned round: the intruder is behind them.
		const away = { ...craft, orientation: lookRotation({ x: -1, y: 0, z: 0 }) };
		// The handover first: no calls while the stick is coming back.
		while (arrival.phase !== 'flight') {
			arrival = stepArrival(arrival, away, STEP).arrival;
			lead = stepLead(lead, route, away, arrival, STEP);
		}
		expect(lead.calls).toBe(0);
		let calls = 0;
		let firstAt = -1;
		for (let t = 0; t < LEAD.callMs * 3 + 100; t += STEP) {
			arrival = stepArrival(arrival, away, STEP).arrival;
			const next = stepLead(lead, route, away, arrival, STEP);
			if (leadCalled(lead, next)) {
				calls++;
				if (firstAt < 0) firstAt = t;
			}
			lead = next;
		}
		expect(calls).toBe(3);
		expect(firstAt).toBeGreaterThan(LEAD.callMs - 2 * STEP);
	});

	it('paces on the gap: full close in, nothing at the wait distance', () => {
		expect(leadPace(0)).toBe(1);
		expect(leadPace(LEAD.near)).toBe(1);
		expect(leadPace((LEAD.near + LEAD.wait) / 2)).toBeCloseTo(0.5, 6);
		expect(leadPace(LEAD.wait)).toBe(0);
	});

	it('is on the scent in front of the nose and near, off it behind or far', () => {
		const player = onRoute(ARRIVAL.length + 300);
		expect(onScent(player, pointAt(route, ARRIVAL.length + 600))).toBe(true);
		expect(onScent(player, pointAt(route, ARRIVAL.length + 100))).toBe(false);
		expect(onScent(player, pointAt(route, ARRIVAL.length + 300 + LEAD.lostGap + 50))).toBe(false);
	});
});

describe('shooting it down (#220, the gun pod; #227, the damage model)', () => {
	it('is the leader tier: sixty rounds, smoking at thirty, down at sixty', () => {
		const { lead } = descend();
		expect(lead.health.max).toBe(TIERS.leader);
		const first = shootLead(lead, 1);
		expect(first.events).toEqual(['hit']);
		expect(first.lead.health.left).toBe(TIERS.leader - 1);
		const half = shootLead(first.lead, TIERS.leader / 2 - 1);
		expect(half.events.at(-1)).toBe('smoking');
		const down = shootLead(half.lead, TIERS.leader);
		expect(down.events.at(-1)).toBe('killed');
		expect(down.events.filter((e) => e === 'killed')).toHaveLength(1);
		expect(leadAlive(down.lead)).toBe(false);
		expect(leadAlive(half.lead)).toBe(true);
	});

	it('down, it stops where it fell and never calls again', () => {
		const start = descend();
		const { craft } = start;
		const away = { ...craft, orientation: lookRotation({ x: -1, y: 0, z: 0 }) };
		let lead = shootLead(start.lead, TIERS.leader).lead;
		const where = lead.position;
		for (let t = 0; t < LEAD.callMs * 2; t += STEP) {
			lead = stepLead(lead, route, away, start.arrival, STEP);
		}
		expect(lead.position).toEqual(where);
		expect(lead.calls).toBe(0);
		expect(lead.moving).toBe(false);
	});

	it('takes nothing from no rounds', () => {
		const { lead } = descend();
		expect(shootLead(lead, 0).lead).toBe(lead);
	});
});

describe('pickScent', () => {
	it('is off unless the link or its switch says ?scent=on', () => {
		expect(pickScent('')).toBe(false);
		expect(pickScent('?scent=off')).toBe(false);
		expect(pickScent('?scent=ON')).toBe(true);
	});
});
