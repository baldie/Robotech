/**
 * Its feet stay on the street until its body leaves it (#2049). David: "when
 * the Glaug crouches. the legs pull up off the ground instead of the upper
 * body moving lower into the crouching position while the feet stay planted.
 * as a result it looks crouched and hovering at the same time."
 *
 * A walker's squat (#1394) already keeps its soles planted (mien.test.ts,
 * #1514). What pulled the legs up was the tuck (core/foes/podGait `tuck`): the
 * step a walker left the street, for a hop or the Glaug's boost-hover, its
 * legs snapped up their whole tuck while its body was still at the street, and
 * snapped down again only on touchdown. Now the tuck eases in with how far its
 * body is off the street, so at the street its soles are on it.
 *
 * Every kind with legs, as drawn (core/foes/pods `foeLook`, what render reads):
 * the walkers off the street in a hop, and Miriya coming down to land.
 */
import { describe, expect, it } from 'vitest';
import { createHealth } from '../combat/damage';
import type { Lead } from '../guide/lead';
import type { Vec3 } from '../math';
import { BOSS_GAIT } from './bossGait';
import { ankleOf, legOf, POD_WALK } from './podGait';
import { FOE_LOOKS, FOE_MODELS, foeLook, PODS } from './pods';
import type { Role } from '../waves/waves';

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

/** Every kind whose legs bend (its model has a rig). */
const LEGGED = (Object.keys(FOE_MODELS) as Role[])
	.map((role) => ({ role, model: FOE_MODELS[role] }))
	.filter(({ model }) => !!FOE_LOOKS[model].rig);

/** Off its feet with its soles `clear` m over the street: a walker in a hop, the boss landing. */
function aloft(role: Role, clear: number): Lead {
	const look = FOE_LOOKS[FOE_MODELS[role]];
	const stand = look.stand ?? BOSS_GAIT.stand;
	const at: Vec3 = { x: 0, y: stand + clear, z: 0 };
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: IDENTITY,
		moving: true,
		health: createHealth('grunt'),
		role,
		...(look.stand !== null
			? { walker: { stand, grounded: false, stride: 0, hopMs: 0, ground: 0 } }
			: { boss: { feet: 'landing', stride: 0 } }),
		roam: { velocity: { x: 0, y: 0, z: 0 } }
	} as unknown as Lead;
}

/** Its lowest sole's height over the street, as drawn, soles at rest `clear` up. */
function soles(role: Role, clear: number): number {
	const model = FOE_MODELS[role];
	const rig = FOE_LOOKS[model].rig!;
	const look = foeLook(aloft(role, clear), PODS, POD_WALK);
	const legs = look.legs!;
	return Math.min(
		...([0, 1] as const).map((s) => {
			const leg = legOf(rig, s);
			const a = ankleOf(leg, legs.turns[s * 3]!, legs.turns[s * 3 + 1]!);
			return clear + legs.lift + a.y - leg.ankle.y;
		})
	);
}

describe('its feet stay on the street until its body leaves it (#2049)', () => {
	it('covers every kind with legs', () => {
		expect(LEGGED.map(({ model }) => model)).toEqual(
			expect.arrayContaining(['regult', 'glaug', 'torrak', 'miriya'])
		);
	});

	it.each(LEGGED)('its soles are on the street as it leaves it or lands ($model)', ({ role }) => {
		for (const clear of [0, 0.01, 0.05])
			expect(soles(role, clear), `${clear} m up`).toBeLessThan(clear + 0.05);
	});

	it.each(LEGGED)(
		'its legs never fold up further than it is off the street ($model)',
		({ role }) => {
			for (let clear = 0; clear <= 12; clear += 0.25) {
				const s = soles(role, clear);
				// Never below where it would stand, never tucked up more than it has risen.
				expect(s, `${clear} m up`).toBeGreaterThan(clear - 0.05);
				expect(s - clear, `${clear} m up`).toBeLessThanOrEqual(clear + 0.05);
			}
		}
	);

	it.each(LEGGED)(
		'well off the street its legs are tucked, as before ($model)',
		({ role, model }) => {
			const tuck = (FOE_LOOKS[model].walk ?? POD_WALK).tuck.y;
			expect(soles(role, 20) - 20).toBeGreaterThan(tuck * 0.5);
		}
	);
});
