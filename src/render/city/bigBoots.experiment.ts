import { toggle } from '../../core/experimentEntry';

// `?boots=big` (./bigBoots pickBigBoots): `view`.
export const order = 292;

export default toggle({
	param: 'boots',
	on: 'big',
	label: 'Bigger boots',
	about: 'On Earth, the rider wears the armour’s big boots on the Cyclone too',
	issue: 4277,
	tag: 'view'
});
