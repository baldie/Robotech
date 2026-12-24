import { toggle } from '../core/experimentEntry';

// `?wingsweep=on` (render/wingSweep pickWingSweep): `view`.
// Wings sweep on boost (#2978): in Fighter in the city, both wings swing back
// against the body while boost is held, and spread again on release.
export const order = 240;

export default toggle({
	param: 'wingsweep',
	on: 'on',
	label: 'Wings sweep on boost',
	about:
		"In the city, your fighter's wings swing back while you hold boost and spread when you let go",
	issue: 2978
});
