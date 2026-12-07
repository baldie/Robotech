import type { Shot } from './capture.ts';

/**
 * The fixed shots (#107). Few on purpose: each costs about a second a frame
 * under SwiftShader, and each baseline is one more file to refresh when a
 * deliberate visual change lands. Add a shot when something broke that none
 * of these would have shown.
 */
export const SHOTS: Shot[] = [
	{
		name: 'title',
		about: "The title screen a friend's link opens on",
		query: '',
		frame: 10
	},
	{
		name: 'spawn',
		about: 'Free flight at the spawn pose: Veritech, SDF-1, stars, HUD',
		query: 'intro=0',
		frame: 30
	},
	{
		name: 'boost',
		about: 'The afterburner plume at boost',
		query: 'intro=0',
		steps: [{ frame: 5, down: ['ShiftLeft'] }],
		frame: 50
	},
	{
		name: 'menu',
		about: 'The settings menu (#128) over the paused flight: toggles, mute, controls, credits',
		query: 'intro=0',
		steps: [{ frame: 20, press: ['Escape'] }],
		frame: 30
	},
	{
		name: 'deck',
		about:
			'The deck shot after the launch press: the fighter on the Prometheus beside the SDF-1, the battle above its arm',
		query: '',
		steps: [{ frame: 5, press: ['Space'] }],
		frame: 60
	}
];
