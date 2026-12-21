import { toggle } from '../../core/experimentEntry';

// `?carhop=on` (core/city/carHop pickCarHop; render/city/biome, carHopView): `view`.
// Car hop (#2404): every mecha footfall makes the parked cars nearby jolt up
// on their springs, rock once and settle.
export const order = 232;

export default toggle({
	param: 'carhop',
	on: 'on',
	label: 'Car hop',
	about: 'Parked cars hop on their springs and settle as a mech walks past',
	issue: 2404
});
