import { toggle } from '../experimentEntry';

// `?hazards=on` (core/city/hazards pickHazards, render/city/breakablesView): a dented
// car's lamps blink amber with its alarm. `?hazards=off` is the default, by link too.
export const order = 70;

export default toggle({
	param: 'hazards',
	on: 'on',
	label: 'Car hazard lights',
	about:
		"A dented car's hazard lights blink amber with its alarm, front and back, and stop when it does",
	issue: 807
});
