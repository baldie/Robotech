import { toggle } from '../experimentEntry';

// `?mpchat=on` (core/net/mpChat pickMpChat): `view`. Multiplayer phase 3, slice 1
// (#2239): Enter or the chat button opens a line, sent as a bubble over your craft
// and a line in everyone's log, in a world joined from the title (#2258).
export const order = 141;

export default toggle({
	param: 'mpchat',
	label: 'Multiplayer: chat',
	about: 'Enter (or the chat button on a phone) to talk in a world joined from the title',
	issue: 2239,
	on: 'on'
});
