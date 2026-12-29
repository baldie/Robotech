import { toggle } from '../experimentEntry';

// `?brakeslide=on` (core/drive/brakeSlide pickBrakeSlide; net/cityRules): `sim`. Brake and full steer at speed slide the Cyclone round to face back (#3587).
export const order = 283;

export default toggle({
	param: 'brakeslide',
	on: 'on',
	label: 'Cyclone brake slide',
	about:
		'On Earth, get the Cyclone going fast, let go of Accelerate, then brake and steer hard at once: it slides round sideways to face what is chasing you. Let go of either and it grips again, pointing where you left it',
	issue: 3587
});
