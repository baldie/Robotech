import { toggle } from '../../core/experimentEntry';

// `?inkdepth=on` (render/city/sheen pickInkDepth; render/city/index, kitView): `view`.
// City outlines (#2249): the ink keeps its bold black near the eye and thins
// toward a soft blue-grey with distance, so the far roofscape calms down.
export const order = 230;

export default toggle({
	param: 'inkdepth',
	on: 'on',
	label: 'City outlines',
	about: 'Outlines that thin and fade to blue-grey with distance, so the far city reads as depth',
	issue: 2249
});
