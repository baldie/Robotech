import { toggle } from '../../core/experimentEntry';

// `?cycloneshow=on` (render/city/cycloneShow pickCycloneShow): `view`.
// The Cyclone's model (#3068) on show at the Earth town's start, going through
// its change, which the one you ride (#2910) does not do yet.
export const order = 242;

export default toggle({
	param: 'cycloneshow',
	on: 'on',
	label: 'Cyclone model',
	about: 'On Earth: the real Cyclone by the start, changing from bike to Battloid and back',
	issue: 3068
});
