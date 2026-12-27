import { toggle } from '../../core/experimentEntry';

// `?drawcap=on` (render/devices/drawSize pickDrawCap; main.ts): `view`.
export const order = 282;

export default toggle({
	param: 'drawcap',
	on: 'on',
	label: 'Lighter drawing on large pages',
	about:
		'On a phone or tablet showing a very large page (such as desktop site), the scene is drawn a little softer to run smoother',
	issue: 3365
});
