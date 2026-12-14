import { describe, expect, it } from 'vitest';
import { FOOT_JETS, footJetNozzles, footJetThrust, footJetsOn } from './footJets';
import { CRAFTS } from '../craft';

const high = FOOT_JETS.liftedAbove + 10;

describe('footJetThrust (#785)', () => {
	it('is out on the ground and near it', () => {
		expect(footJetThrust(0, 0)).toBe(0);
		expect(footJetThrust(FOOT_JETS.groundedBelow, 5)).toBe(0);
		expect(footJetThrust(FOOT_JETS.groundedBelow - 3, 20)).toBe(0);
	});

	it('burns at a hover once it is well off the ground', () => {
		expect(footJetThrust(high, 0)).toBeCloseTo(FOOT_JETS.hover);
	});

	it('burns harder climbing and softer dropping', () => {
		const hover = footJetThrust(high, 0);
		const climb = footJetThrust(high, 10);
		const drop = footJetThrust(high, -10);
		expect(climb).toBeGreaterThan(hover);
		expect(drop).toBeLessThan(hover);
		expect(drop).toBeGreaterThan(0);
	});

	it('stays within 0-1 however hard it climbs or falls', () => {
		expect(footJetThrust(high, 1000)).toBe(1);
		expect(footJetThrust(high, -1000)).toBeCloseTo(FOOT_JETS.falling);
	});

	it('lights gradually as it leaves the ground, not with a snap', () => {
		const mid = footJetThrust((FOOT_JETS.groundedBelow + FOOT_JETS.liftedAbove) / 2, 0);
		expect(mid).toBeGreaterThan(0);
		expect(mid).toBeLessThan(FOOT_JETS.hover);
		let last = 0;
		for (let h = 0; h <= high; h += 0.5) {
			const t = footJetThrust(h, 0);
			expect(t).toBeGreaterThanOrEqual(last);
			last = t;
		}
	});

	it('is out while the foe walks, whatever its height', () => {
		expect(footJetThrust(high, 5, true)).toBe(0);
	});
});

describe('footJetNozzles', () => {
	const armour = CRAFTS.queadluun.nozzles;

	it('the power armour has a foot nozzle under each sole', () => {
		const feet = armour.filter((n) => n.group === 'foot');
		expect(feet).toHaveLength(2);
		// Standing as loaded the soles are its lowest nozzles.
		for (const n of armour.filter((n) => n.group !== 'foot'))
			for (const f of feet) expect(n.position.y).toBeGreaterThan(f.position.y);
	});

	it('its feet burn in its own blue, as its backpack, as long as the player’s (#808 B, #398)', () => {
		const plume = CRAFTS.queadluun.plume;
		const feet = plume.foot ?? plume;
		expect({ core: feet.core, edge: feet.edge, diamond: feet.diamond }).toEqual({
			core: plume.core,
			edge: plume.edge,
			diamond: plume.diamond
		});
		// Cool, not the Veritech's gold: blue leads red in the body.
		expect(feet.edge[2]).toBeGreaterThan(feet.edge[0]);
		expect(feet.edge).not.toEqual(CRAFTS.veritech.plume.edge);
		expect(plume.footLength).toBe(20);
	});

	it('on, the nozzles are as the craft lists them', () => {
		expect(footJetNozzles(armour, true)).toBe(armour);
	});

	it('off, the feet burn as the verniers they were, with the main thrust', () => {
		const off = footJetNozzles(armour, false);
		expect(off.some((n) => n.group === 'foot')).toBe(false);
		expect(off.filter((n) => n.group === 'vernier')).toHaveLength(2);
		expect(off.map((n) => n.position)).toEqual(armour.map((n) => n.position));
	});
});

describe('footJetsOn', () => {
	it('reads ?footjets=off, and is on otherwise', () => {
		expect(footJetsOn('?footjets=off')).toBe(false);
		expect(footJetsOn('?footjets=OFF')).toBe(false);
		expect(footJetsOn('?footjets=0')).toBe(false);
		expect(footJetsOn('')).toBe(true);
		expect(footJetsOn('?footjets=on')).toBe(true);
	});
});
