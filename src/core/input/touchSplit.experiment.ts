import { choice } from '../experimentEntry';

// `?touchsplit=off` (core/input/touch pickTouchSplit): `view`. Split-screen
// touch controls (#2054): left half moves, right half aims. On by default;
// `off` brings back one-finger drag.
export const order = 140;

export default choice({
	param: 'touchsplit',
	label: 'Touch layout',
	about: 'Split screen: left half moves, right half aims; one-finger drag is the previous layout',
	issue: 2054,
	options: [
		{ value: 'on', label: 'Split screen' },
		{ value: 'off', label: 'One-finger drag' }
	]
});
