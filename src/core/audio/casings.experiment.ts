import { toggle } from '../experimentEntry';

// `?gunbrass=on` (core/audio/casings pickGunBrass): `view`.
// See and hear the GU-11's 55 mm brass casings eject and clatter onto the street in Guardian or Battloid (#2226, #2310).
export const order = 152;

export default toggle({
	param: 'gunbrass',
	label: 'Gun pod brass',
	about:
		'See and hear 55 mm brass casings eject from the GU-11 and clatter onto the street in Guardian or Battloid',
	issue: 2310,
	on: 'on'
});
