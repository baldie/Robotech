/** Another player's Battloid taking aim (#4077), from its drawn poses. */
import { describe, expect, it } from 'vitest';
import type { Pose, PoseArms } from '../../core/net/mp/messages';
import { createRemoteArms } from './remoteArms';

const AT = { x: 40, y: 30, z: 90 };
const pose = (tick: number, arms: Partial<PoseArms> = {}, stand = 1): Pose => ({
	...{ tick, body: 'craft', form: 'battloid', progress: 1, stand, park: 0 },
	...{ x: 0, y: 11, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 },
	arms: { idle: true, fired: 0, ...arms }
});
/** The arms after `ticks`, a round every third. */
const fired = (search = '', more: Partial<PoseArms> = {}) => {
	const arms = createRemoteArms(search);
	let last = arms.step(pose(0));
	for (let t = 1; t <= 30; t++)
		last = arms.step(pose(t, { fired: Math.floor(t / 3), aim: AT, ...more }));
	return { arms, last };
};

describe("another player's Battloid takes aim as it fires (#4077)", () => {
	it('puts both hands on the gun, at the point its rounds go to, feet wide if it stands', () => {
		expect(fired().last?.aim).toMatchObject({ amount: 1, feet: 1, target: AT });
		expect(fired('', { idle: false }).last?.aim).toMatchObject({ amount: 1, feet: 0 });
	});

	it('comes off the gun once it stops', () => {
		const { arms } = fired();
		let last = arms.step(pose(31, { fired: 10, aim: AT }));
		for (let t = 32; t < 120; t++) last = arms.step(pose(t, { fired: 10, aim: AT }));
		expect(last?.aim).toBeNull();
		expect(last?.rest).toBe(1);
	});

	it('takes no aim for rounds fired before it was first seen, nor with a hand in use', () => {
		expect(createRemoteArms('').step(pose(5, { fired: 400, aim: AT }))?.aim).toBeNull();
		const reach = { amount: 1, target: AT, lean: 0 };
		expect(fired('', { reach }).last?.aim).toBeNull();
	});

	it('is as before with ?takeaim=off', () => {
		expect(fired('?takeaim=off').last?.aim ?? null).toBeNull();
	});
});
