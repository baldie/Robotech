import { toggle } from '../experimentEntry';

// `?bootdrop=on` (core/drive/bootDrop pickBootDrop; net/cityRules): `sim`. A hard landing in the Cyclone's armour crushes one Invid Scout under your boots and knocks nearby Invid back (#3585).
export const order = 282;

export default toggle({
	param: 'bootdrop',
	on: 'on',
	label: 'Boot drop',
	about:
		"On Earth, jump or drop from height in the Cyclone's armour and come down boots first on an Invid Scout to crush it, throwing nearby Invid back to recover",
	issue: 3585
});
