/** Why a join came to nothing, kept over the reload it ends in (#3344). Stubs. */
type NoteStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const AWAY_TOO_LONG = 'You were away too long, so your place was given up.';
export const NO_ANSWER = 'That world did not answer.';

export function leaveNote(_store: NoteStore | null, _why: string): void {}

export function takeNote(_store: NoteStore | null): string | null {
	return null;
}
