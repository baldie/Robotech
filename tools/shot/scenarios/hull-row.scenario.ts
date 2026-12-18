import { SHOT_CITY, LIFT, type Scenario } from './common.ts';

/**
 * Hull then shield in one row (#1823): `name` in the air over the city, on a
 * desktop and on a phone held sideways (the compact HUD, #687), a finger
 * landed and lifted there so the HUD draws for touch.
 */
function hullRow(name: string, what: string, extra: string): Record<string, Scenario> {
	const query = `${SHOT_CITY}&at=chase${extra}`;
	return {
		[name]: { about: `Hull and shield row (#1823): ${what}`, query, frame: 30, hud: true },
		[`${name}-phone`]: {
			about: `Hull and shield row on a phone held sideways (#1823, #687): ${what}`,
			query,
			frame: 30,
			hud: true,
			device: 'phone-landscape',
			steps: LIFT
		}
	};
}

export const order = 435;

export default {
	...hullRow(
		'hull-full',
		'a whole machine: three solid hull ticks, then five solid blue shield ticks (#2011)',
		''
	),
	...hullRow(
		'hull-hit',
		'one hull hit in with the shield back to full: two lit hull ticks, one dark, the shield whole',
		'&shothull=1'
	),
	...hullRow(
		'hull-last',
		'one hull hit left: the last hull tick and the label flash red, beside the alarm',
		'&shothull=2'
	)
} satisfies Record<string, Scenario>;
