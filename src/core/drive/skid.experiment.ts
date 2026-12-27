import { toggle } from '../experimentEntry';

// `?skid=on` (core/drive/skid pickSkid; net/cityRules): `sim`. Transform at speed starts the change at once, and the Cyclone's armour skids to a stop on its feet (#3372).
export const order = 281;

export default toggle({
	param: 'skid',
	on: 'on',
	label: 'Skid into armour',
	about:
		'On Earth, press Transform on the Cyclone at any speed: it folds round you without braking, and you skid to a stop on your boots, already able to fire. Steer it a little, or keep pushing ahead to run out of it',
	issue: 3372
});
