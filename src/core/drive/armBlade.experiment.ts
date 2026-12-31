import { toggle } from '../experimentEntry';

// `?armblade=on` (./armBlade pickArmBlade): `sim`.
export const order = 280;

export default toggle({
	param: 'armblade',
	on: 'on',
	label: 'Arm blade',
	about:
		'On Earth, sprinting in the Cyclone’s armour: Fire close to an Invid cuts it with the blade on your right arm',
	issue: 3817,
	tag: 'sim'
});
