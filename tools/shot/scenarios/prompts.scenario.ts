import { SHOT_CITY, LIFT, type Scenario } from './common.ts';

/**
 * Input prompts (#1480, #1593 C): the same three moments on a desktop and a phone
 * (`glyphs=pad` draws a pad's glyphs). On a phone a finger lands
 * and lifts first, so the HUD draws for touch.
 */
const PROMPT_MOMENTS: Record<string, { about: string; query: string }> = {
	repair: {
		about: 'On foot beside the damaged Veritech with a repair kit: Get in, and the hold to repair',
		query: `${SHOT_CITY}&at=chase&repairpose=1`
	},
	fighter: {
		about: "The fighter over the city: the right column's Missiles, Fire and Transform",
		query: `${SHOT_CITY}&at=chase`
	},
	battloid: {
		about: "Battloid on the street: Get out, Fire and Transform's tap and hold",
		query: `${SHOT_CITY}&at=backtohull`
	}
};
const promptScenarios = (): Record<string, Scenario> =>
	Object.fromEntries(
		Object.entries(PROMPT_MOMENTS).flatMap(([name, m]) => [
			[
				`prompts-${name}`,
				{ about: `Input prompts (#1480): ${m.about}`, query: m.query, frame: 20, hud: true }
			],
			[
				`prompts-${name}-phone`,
				{
					about: `Input prompts (#1480) on a phone: ${m.about}`,
					query: m.query,
					frame: 20,
					hud: true,
					device: 'phone',
					steps: LIFT
				}
			]
		])
	);

export const order = 50;

export default promptScenarios();
