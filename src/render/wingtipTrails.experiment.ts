import { toggle } from '../core/experimentEntry';

// `?wingtiptrails=on` (render/wingtipTrails pickWingtipTrails): `view`.
// Cel-inked wingtip condensation ribbons (#2143) streaming off both VF-1 wingtips
// on entry into Macross City and during hard banks or boost in Fighter mode.
export const order = 210;

export default toggle({
	param: 'wingtiptrails',
	on: 'on',
	label: 'Wingtip trails',
	about:
		'Cel-inked condensation ribbons stream off both wingtips on Macross City entry, hard banks, and boost in Fighter mode',
	issue: 2143
});
