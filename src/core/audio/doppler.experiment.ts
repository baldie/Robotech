import { toggle } from '../experimentEntry';

// `?flybydoppler=on` (core/audio/intruder pickFlybyDoppler): `view`.
// Bend a Zentraedi flyer's engine pitch with Doppler shift as it whips past at close range (#2227).
export const order = 155;

export default toggle({
	param: 'flybydoppler',
	label: 'Flyby Doppler',
	about: "Bend a Zentraedi flyer's engine pitch with Doppler shift as it whips past at close range",
	issue: 2227,
	on: 'on'
});
