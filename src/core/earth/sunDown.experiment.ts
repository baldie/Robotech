import { toggle } from '../experimentEntry';

// `?sundown=on` (./sunDown pickSunDown): `view`. It only lights the town; no rule reads it.
export const order = 284;

export default toggle({
	param: 'sundown',
	on: 'on',
	label: 'The sun goes down',
	about:
		'On Earth the sun sinks in the lull between waves: the first is fought in the afternoon, the second in gold light, the third at sunset. In endless waves it comes back up and goes down again',
	issue: 4264,
	tag: 'view'
});
