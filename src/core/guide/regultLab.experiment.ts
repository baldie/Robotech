import { toggle } from '../experimentEntry';

export const order = 190;
export default toggle({
	param: 'regultlab',
	on: 'on',
	label: 'Learned Regult AI',
	about: 'One walking Regult in Macross City uses learned tactics. Press I to inspect its choices.',
	issue: 2100
});
