import { toggle } from '../core/experimentEntry';

// `?crouch=on` (render/catapultCrouch pickCatapultCrouch): `view`.
// Catapult crouch (#2980): in the opening, the nose sinks on its front wheel
// before the catapult fires, and springs up as it does.
export const order = 244;

export default toggle({
	param: 'crouch',
	on: 'on',
	label: 'Catapult crouch',
	about:
		'On the Prometheus, your Veritech crouches on its nose wheel before the catapult throws it',
	issue: 2980
});
