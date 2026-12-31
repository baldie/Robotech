import { choice } from '../../core/experimentEntry';
import { PREVIEWS } from './modelPreviews';

// `?preview=<word>` (render/city/modelPreview pickPreview): `view`.
// Model preview (#3246): one switch for every model being got ready, a choice each.
export const order = 270;

export default choice({
	param: 'preview',
	label: 'Model preview',
	about: 'A new model, going through its moves a few steps from the start of an Earth run',
	issue: 3246,
	tag: 'view',
	options: [
		{ value: 'off', label: 'Off' },
		...PREVIEWS.filter((p) => !p.unlisted).map(({ word, label }) => ({ value: word, label }))
	]
});
