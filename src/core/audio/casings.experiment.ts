import { toggle } from '../experimentEntry';

// `?gunbrass=on` (core/audio/casings pickGunBrass): `view`.
// Hear heavy 55 mm brass casings clatter onto the street after a GU-11 burst in Guardian or Battloid (#2226).
export const order = 152;

export default toggle({
	param: 'gunbrass',
	label: 'Gun pod brass',
	about:
		'Hear heavy 55 mm brass casings clatter onto the street after a GU-11 burst in Guardian or Battloid',
	issue: 2226,
	on: 'on'
});
