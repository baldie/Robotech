/**
 * The room in a SharedWorker (#1556): every page with the tracer on connects
 * here, and the worker's timer ticks the room at 60 Hz, as a host's clock
 * does (spec section 4.3). The room is core and steps nothing (a relay); this
 * file is only its driver: ports in, a timer, nothing else.
 */
import { createRoomHost } from '../../core/net/mp/host';
import { createRoom } from '../../core/net/mp/room';
import { portLink } from '../../core/net/mp/tabPipe';
import { isRoomUp } from '../../core/net/mp/wire';
import type { Port } from '../../core/net/port';
import type { RoomDown, RoomUp } from '../../core/net/mp/messages';

const STEP = 1000 / 60;
const host = createRoomHost(createRoom());
const scope = self as unknown as {
	onconnect: ((event: { readonly ports: readonly Port[] }) => void) | null;
};
scope.onconnect = (event) => {
	const port = event.ports[0];
	if (port) host.connect(portLink<RoomDown, RoomUp>(port, isRoomUp));
};
// The host's clock: the worker's own, through an accumulator so a late timer catches up.
let last = performance.now();
let carry = 0;
setInterval(() => {
	const now = performance.now();
	carry = Math.min(carry + now - last, 250);
	last = now;
	while (carry >= STEP) {
		carry -= STEP;
		host.tick();
	}
}, STEP);
