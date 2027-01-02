import { describe, expect, it } from 'vitest';
import type { Pose } from '../../core/net/mp/messages';
import { createPilot, heightAt, lookFrom, PILOT } from '../../core/onfoot/pilot';
import { interiorFocusOf } from './interiorFocus';

function makePose(overrides: Partial<Pose> = {}): Pose {
	return {
		tick: 1,
		body: 'craft',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x: 600,
		y: 12,
		z: 400,
		qx: 0,
		qy: 0,
		qz: 0,
		qw: 1,
		...overrides
	};
}

describe('interiorFocusOf (#4566)', () => {
	const deadCraft = { x: 0, y: 200, z: 0 };
	const deadPilot = createPilot({ x: 10, y: 0, z: 20 }, 0);

	it('uses the local player when not spectating', () => {
		expect(interiorFocusOf(null, deadPilot, deadCraft, null, PILOT)).toEqual({
			kind: 'foot',
			x: 10,
			y: 0,
			z: 20,
			headY: lookFrom(deadPilot, PILOT).head.y
		});
		expect(
			interiorFocusOf(null, null, deadCraft, { form: 'battloid', grounded: true }, PILOT)
		).toEqual({
			kind: 'craft',
			x: 0,
			y: 200,
			z: 0,
			groundedWalker: true
		});
		expect(
			interiorFocusOf(null, null, deadCraft, { form: 'fighter', grounded: true }, PILOT)
		).toEqual({
			kind: 'craft',
			x: 0,
			y: 200,
			z: 0,
			groundedWalker: false
		});
	});

	it('focuses on a watched teammate on foot (standing or crouching) regardless of how the local player died', () => {
		const standing = makePose({ body: 'pilot', x: 600, y: 6.4, z: 400 });
		const crouching = makePose({ body: 'pilot', x: 600, y: 6.4, z: 400, stance: 'crouch' });

		for (const localPilot of [null, deadPilot]) {
			expect(interiorFocusOf(standing, localPilot, deadCraft, null, PILOT)).toEqual({
				kind: 'foot',
				x: 600,
				y: 6.4,
				z: 400,
				headY: 6.4 + heightAt(0, PILOT) - 0.12
			});
			expect(interiorFocusOf(crouching, localPilot, deadCraft, null, PILOT)).toEqual({
				kind: 'foot',
				x: 600,
				y: 6.4,
				z: 400,
				headY: 6.4 + heightAt(1, PILOT) - 0.12
			});
		}
	});

	it('focuses on a watched teammate in a car at foot scale', () => {
		const inCar = makePose({
			body: 'pilot',
			x: 600,
			y: 0.4,
			z: 400,
			car: {
				key: 7,
				seat: 'driver',
				pitch: 0,
				roll: 0,
				lift: 0,
				health: 100,
				dead: false,
				blown: false
			}
		});
		expect(interiorFocusOf(inCar, null, deadCraft, null, PILOT)).toEqual({
			kind: 'foot',
			x: 600,
			y: 0.4,
			z: 400,
			headY: 0.4 + heightAt(0, PILOT) - 0.12
		});
	});

	it('focuses on a watched teammate in a Veritech regardless of how the local player died', () => {
		const walker = makePose({ body: 'craft', form: 'battloid', x: 600, y: 0, z: 400 });
		const airborne = makePose({
			body: 'craft',
			form: 'guardian',
			air: true,
			x: 600,
			y: 45,
			z: 400
		});
		const fighter = makePose({ body: 'craft', form: 'fighter', x: 600, y: 30, z: 400 });

		for (const localPilot of [null, deadPilot]) {
			expect(interiorFocusOf(walker, localPilot, deadCraft, null, PILOT)).toEqual({
				kind: 'craft',
				x: 600,
				y: 0,
				z: 400,
				groundedWalker: true
			});
			expect(interiorFocusOf(airborne, localPilot, deadCraft, null, PILOT)).toEqual({
				kind: 'craft',
				x: 600,
				y: 45,
				z: 400,
				groundedWalker: false
			});
			expect(interiorFocusOf(fighter, localPilot, deadCraft, null, PILOT)).toEqual({
				kind: 'craft',
				x: 600,
				y: 30,
				z: 400,
				groundedWalker: false
			});
		}
	});
});
