import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1040;

export default {
	'car-in-driver': {
		about:
			"Into a car on the driver's side (#1333): its door left open, the pilot gets in on the Use (F, #1383), the door shuts and they sit at the wheel, the key turned",
		// Sedan 17 of city 5, its driver's door open; the pilot beside that door, facing the car's way.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-10.49:0:-559.28:244.4`,
		frameMs: 48,
		steps: [{ frame: 6, press: ['KeyF'] }],
		frame: 28,
		// Over the car's roof from its right, down through the glass to the seats.
		camera: 'pilot,5,~150,-50'
	}
} satisfies Record<string, Scenario>;
