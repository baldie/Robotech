import { describe, expect, it } from 'vitest';
import { CLOUD_FOOTER } from './agent-comment.ts';
import { guardGhArgs, loneCapitalFirstLine, type GuardIO } from './comment-guard.ts';

const files: Record<string, string> = {};
const io: GuardIO = {
	readFile: (p) => files[p] ?? '',
	writeTemp: (c, name) => {
		const p = `/tmp/${name}-${Object.keys(files).length}`;
		files[p] = c;
		return p;
	}
};
const R = 'repos/baldie/Robotech';
const run = (args: string[], cloud = true) => guardGhArgs(args, cloud, io);
const bodyOf = (r: ReturnType<typeof run>): string => {
	if ('error' in r) throw new Error(r.error);
	const spec = r.args.find((x) => x.startsWith('body='))!;
	const v = spec.slice(5);
	return v.startsWith('@') ? files[v.slice(1)]! : v;
};

describe('loneCapitalFirstLine', () => {
	it('flags a single capital letter, with a note below', () => {
		expect(loneCapitalFirstLine('B')).toBe(true);
		expect(loneCapitalFirstLine('\n B \nbecause')).toBe(true);
		expect(loneCapitalFirstLine('Because B')).toBe(false);
		expect(loneCapitalFirstLine('b')).toBe(false);
		expect(loneCapitalFirstLine('Ok\nB')).toBe(false);
	});
});

describe('guardGhArgs refuses a lone capital letter (#2626)', () => {
	it.each([
		['comment', ['api', `${R}/issues/5/comments`, '-f', 'body=A\n\nnote']],
		['review', ['api', `${R}/pulls/5/reviews`, '-f', 'body=C', '-f', 'event=COMMENT']],
		['issue create', ['api', `${R}/issues`, '-f', 'title=t', '-f', 'body=D']],
		['issue edit', ['api', '-X', 'PATCH', `${R}/issues/5`, '-f', 'body=B']],
		['pr create', ['api', `${R}/pulls`, '-F', 'body=@/tmp/x']],
		['pr edit', ['api', `${R}/pulls/9`, '--method', 'PATCH', '-f', 'body=E']]
	])('%s', (_n, args) => {
		files['/tmp/x'] = 'A';
		const r = run(args);
		expect(r).toHaveProperty('error');
		expect((r as { error: string }).error).toContain('lone capital letter');
	});
	it('refuses in a JSON --input body', () => {
		files['/tmp/in.json'] = JSON.stringify({ body: 'A' });
		expect(run(['api', `${R}/issues/5/comments`, '--input', '/tmp/in.json'])).toHaveProperty(
			'error'
		);
	});
});

describe('guardGhArgs footer (#2626)', () => {
	it('appends the footer in a cloud session, once', () => {
		const first = run(['api', `${R}/issues/5/comments`, '-f', 'body=Done.']);
		const body = bodyOf(first);
		expect(body).toBe(`Done.\n\n${CLOUD_FOOTER}\n`);
		const again = run(['api', `${R}/issues/5/comments`, '-f', `body=${body}`]);
		expect(bodyOf(again)).toBe(body);
	});
	it('leaves a body with another agent marker alone', () => {
		const b = 'Hi\n\n— posted by Lark, cloud (shows as baldie: #1064)';
		expect(bodyOf(run(['api', `${R}/issues/5/comments`, '-f', `body=${b}`]))).toBe(b);
	});
	it('does not append outside a cloud session', () => {
		expect(bodyOf(run(['api', `${R}/issues/5/comments`, '-f', 'body=Done.'], false))).toBe('Done.');
	});
	it('rewrites a -F body file and a --input file', () => {
		files['/tmp/b.md'] = 'Body text';
		const r = run([
			'api',
			`${R}/pulls`,
			'-f',
			'title=t',
			'-F',
			'body=@/tmp/b.md',
			'--jq',
			'.html_url'
		]);
		expect(bodyOf(r)).toBe(`Body text\n\n${CLOUD_FOOTER}\n`);
		files['/tmp/j.json'] = JSON.stringify({ body: 'Hello', event: 'COMMENT' });
		const j = run(['api', `${R}/pulls/3/reviews`, '--input', '/tmp/j.json']) as { args: string[] };
		const parsed = JSON.parse(files[j.args[j.args.length - 1]!]!) as {
			body: string;
			event: string;
		};
		expect(parsed).toEqual({ body: `Hello\n\n${CLOUD_FOOTER}\n`, event: 'COMMENT' });
	});
});

describe('guardGhArgs review fixes (#2626)', () => {
	it('signs a body that merely mentions PR # or Closes #', () => {
		const r = run(['api', `${R}/issues/5/comments`, '-f', 'body=Fixed in PR #12, ready.']);
		expect(bodyOf(r)).toBe(`Fixed in PR #12, ready.\n\n${CLOUD_FOOTER}\n`);
	});
	it.each([['-fbody=A'], ['--raw-field=body=A'], ['--field=body=A']])(
		'refuses attached %s',
		(f) => {
			const args = f.startsWith('-fb')
				? ['api', `${R}/issues/5/comments`, f]
				: [
						'api',
						`${R}/issues/5/comments`,
						...(f.startsWith('--raw') ? ['--raw-field', 'body=A'] : ['--field=body=A'])
					];
			expect(run(args)).toHaveProperty('error');
		}
	);
	it('refuses --input=file and stdin bodies with a clear message', () => {
		files['/tmp/a.json'] = JSON.stringify({ body: 'A' });
		expect(run(['api', `${R}/issues/5/comments`, '--input=/tmp/a.json'])).toHaveProperty('error');
		expect(run(['api', `${R}/issues/5/comments`, '--input', '-'])).toHaveProperty('error');
		expect(run(['api', `${R}/issues/5/comments`, '-F', 'body=@-'])).toHaveProperty('error');
	});
});

describe('guardGhArgs passes everything else through', () => {
	it.each([
		['read', ['api', `${R}/issues/5/comments`]],
		['non-gh-api', ['issue', 'list']],
		['labels', ['api', `${R}/issues/5/labels`, '-f', 'labels[]=bug']],
		['contents upload', ['api', '-X', 'PUT', `${R}/contents/a.png`, '-f', 'body=A']],
		['status', ['api', `${R}/statuses/abc`, '-f', 'state=success', '-f', 'description=A']]
	])('%s', (_n, args) => {
		expect(run(args)).toEqual({ args });
	});
});
