// The Alpha Fighter (#4473) among everything else in its town: what it does to the houses
// and what the Invid do with it over them. Flying it is net/alphaFlight.test.ts's.
import { describe, expect, it } from 'vitest';
import { startRun } from '../net/start';
import { useOffer, type Run } from '../run';
import { ALPHA_FLIGHT, ALPHA_SHAPE } from './alphaFlight';
import {
	besideJet,
	end,
	fly,
	flying,
	inAir,
	jetOf,
	phaseOf,
	press,
	rolledOut,
	rulesOf,
	toward
} from './alphaFlight.checks';
import { ALPHA_BODY, hangarSolids } from './alphaHangar';

const rules = rulesOf(5);

describe('the Alpha Fighter in its town (#4473)', () => {
	it('can bring a house down', () => {
		const { layout } = rules.scouts!.world;
		const id = layout.buildings.findIndex((b) => !b.prefab);
		const { lot } = layout.buildings[id]!;
		const at = { x: (lot.x0 + lot.x1) / 2, y: 6, z: (lot.z0 + lot.z1) / 2 };
		const far = { x: at.x, y: 130, z: at.z + 260 };
		let run = flying(rules);
		for (let pass = 0; pass < 12 && !run.ruins?.buildings.hurt[id]?.fallAt; pass++) {
			run = { ...inAir(run, far, Math.PI, 60), missiles: { ...run.missiles!, reloadMs: 0 } };
			run = end(
				run,
				fly(run, rules, 2600, (r, t) => ({
					stick: toward(r, at),
					missile: () => t === 30,
					fire: () => true
				}))
			);
		}
		expect(run.ruins?.buildings.hurt[id]?.fallAt).toBeDefined();
	}, 30_000);

	it('flies a wave out over the Invid, who hunt it, with nothing going wrong', () => {
		const waves = rulesOf(5, '&alphahives=on&at=chase&wave=7');
		const start = startRun(waves, {
			from: 'deck',
			speed: 0,
			stages: [{ kind: 'hangar', state: 'over' }]
		});
		const steps = fly(start, waves, 30_000, (r, t) => {
			const a = t / 220;
			const to = { x: Math.sin(a) * 220, y: 60 + 50 * Math.sin(a * 3), z: Math.cos(a) * 220 };
			return {
				stick: { ...toward(r, to), throttle: 0.3 },
				fire: () => t % 90 < 40,
				missile: () => t % 400 === 0
			};
		});
		const run = end(start, steps);
		const numbers = JSON.stringify([run.craft, run.scouts, run.alphaHangar, run.foot]);
		expect(numbers).not.toMatch(/null,"y"|NaN/);
		expect((run.scouts ?? []).every((s) => Number.isFinite(s.position.x + s.position.z))).toBe(
			true
		);
		expect(run.death.mia).toBeNull();
	}, 60_000);

	it('breaks nothing in the street as its pilot gets in, wherever the run had its craft till then', () => {
		const start = besideJet(rules);
		const on = fly(start, rules, 200, press());
		expect(phaseOf(end(start, on))).toBe('out');
		expect(on.every((s) => !s.street)).toBe(true);
		expect(end(start, on).street?.damage).toEqual(start.street?.damage);
	});

	it('is never left where the storm would keep its pilot from it', () => {
		const code = rules.alphaHangar!.flight;
		const out = rolledOut(rules);
		const on = (x: number, z: number): Run => {
			const craft = { ...out.craft, position: { ...out.craft.position, x, z } };
			const jet = { ...jetOf(out)!, position: craft.position };
			return { ...out, craft, craftBefore: craft, alphaHangar: { ...out.alphaHangar!, jet } };
		};
		for (const [x, z] of [
			[-1100, 0],
			[-1200, 0],
			[0, -1000],
			[0, -1300],
			[1900, 900]
		] as const) {
			const run = on(x, z);
			const after = end(run, fly(run, rules, 300, press()));
			expect(useOffer(run, rules), `${x}, ${z}`).toBeNull();
			expect(after.foot, `${x}, ${z}`).toBeNull();
			expect(code.stormbound(after), `${x}, ${z}`).toBe(true);
			// Nor by whoever leaves the world from there: it is back in its hangar.
			expect(code.left(run).alphaHangar!.jet).toBeUndefined();
			// It still takes off.
			const up = fly(
				run,
				rules,
				30_000,
				() => ({ stick: { throttle: 1 } }),
				(r) => phaseOf(r) === 'fly'
			);
			expect(phaseOf(end(run, up)), `${x}, ${z}`).toBe('fly');
		}
		// Short of it, they get out and back in.
		const near = on(-700, -500);
		expect(code.stormbound(near)).toBe(false);
		expect(useOffer(near, rules)).toBe('out');
		expect(end(near, fly(near, rules, 300, press())).foot).toBeTruthy();
	}, 30_000);

	it('takes its boxes with it, and is solid where it is left', () => {
		const home = besideJet(rules);
		const boxes = () => hangarSolids(rules.alphaHangar!.at).alpha.map((b) => b.center.y);
		fly(home, rules, 50);
		expect(Math.min(...boxes())).toBeGreaterThan(0);
		const out = rolledOut(rules);
		fly(out, rules, 50);
		expect(Math.max(...boxes())).toBeLessThan(0);
		const left = end(out, fly(out, rules, 300, press()));
		const { x, z } = out.craft.position;
		const near = rules.alphaHangar!.flight.aroundIt(left, { near: () => [] }).near(x, z, 3, 0, 3);
		expect(near).toHaveLength(ALPHA_BODY.length);
		// A run where it never left stands it back.
		fly(home, rules, 50);
		expect(Math.min(...boxes())).toBeGreaterThan(0);
	});

	it('loses a third of itself to a claw, and mends at home', () => {
		const out = rolledOut(rules);
		const hit = {
			...out,
			alphaHangar: { ...out.alphaHangar!, jet: { ...jetOf(out)!, harm: 1, home: true as const } }
		};
		expect(phaseOf(hit)).toBe('wheels');
		const code = rules.alphaHangar!.flight;
		expect(code.hullOf(hit)).toEqual({ level: 4, max: 6 });
		expect(jetOf(code.filled(hit))!.harm).toBeLessThan(1);
	});

	it('has a body no bigger than the jet that is drawn', () => {
		const wide = Math.max(...ALPHA_SHAPE.map((b) => Math.abs(b.at.x) + b.radius));
		const long = Math.max(...ALPHA_SHAPE.map((b) => Math.abs(b.at.z) + b.radius));
		expect(wide).toBeLessThan(4);
		expect(long).toBeLessThan(5.3);
		expect(ALPHA_FLIGHT.stands).toBeGreaterThan(long);
	});
});
