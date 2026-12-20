import { choice } from '../experimentEntry';

// `?mpjoin=on` (core/net/mp/worlds pickMpJoin): `view`. Multiplayer phase 2 (#2213):
// shows the world row under the title's launch line and the join window. Off by
// default; with it off, the title and boot chunk do not change and the page never
// contacts the server.
export const order = 140;

export default choice({
	param: 'mpjoin',
	label: 'Multiplayer: title and world list',
	about: 'Show live multiplayer worlds under the title launch line with a join window',
	issue: 2213,
	options: [
		{ value: 'off', label: 'Off' },
		{ value: 'on', label: 'On' }
	]
});
