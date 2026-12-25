import { toggle } from '../../core/experimentEntry';

// `?scoutmarks=off` (ui/hud/alertMark pickScoutMarks): `view`.
export const order = 250;

export default toggle({
	param: 'scoutmarks',
	on: 'off',
	label: 'Invid without ? and !',
	about: 'On Earth: no marks over an Invid Scout, so only its body says it is looking or has you',
	issue: 2909
});
