import { describe, expect, it } from 'vitest';
import {
	buildBody,
	buildPayload,
	parseDiffLines,
	parseReview,
	splitFindings,
	type Finding
} from './review';

const diff = [
	'diff --git a/src/a.ts b/src/a.ts',
	'index 111..222 100644',
	'--- a/src/a.ts',
	'+++ b/src/a.ts',
	'@@ -1,3 +10,4 @@ function x() {',
	' context',
	'-removed',
	'+added one',
	'+added two',
	' tail',
	'diff --git a/gone.ts b/gone.ts',
	'deleted file mode 100644',
	'--- a/gone.ts',
	'+++ /dev/null',
	'@@ -1,2 +0,0 @@',
	'-a',
	'-b',
	'diff --git a/src/new.ts b/src/new.ts',
	'new file mode 100644',
	'--- /dev/null',
	'+++ b/src/new.ts',
	'@@ -0,0 +1,2 @@',
	'+one',
	'+++two',
	''
].join('\n');

const finding = (over: Partial<Finding> = {}): Finding => ({
	path: 'src/a.ts',
	line: 11,
	severity: 'must-fix',
	body: 'Broken when empty.\nUse a guard.',
	...over
});

describe('parseReview', () => {
	const valid = { summary: 'Looks fine', findings: [finding()] };

	it('parses plain JSON', () => {
		expect(parseReview(JSON.stringify(valid))).toEqual(valid);
	});

	it('parses JSON inside a code fence with chatter around it', () => {
		const text = `Here you go\n\`\`\`json\n${JSON.stringify(valid)}\n\`\`\`\nDone`;
		expect(parseReview(text)).toEqual(valid);
	});

	it('accepts an empty findings list', () => {
		expect(parseReview('{"summary":"No important issues found.","findings":[]}').findings).toEqual(
			[]
		);
	});

	it.each([
		['empty text', '', /No JSON object/],
		['no braces', 'nothing here', /No JSON object/],
		['broken JSON', '{"summary": ', /No JSON object|not valid JSON/],
		['broken JSON body', '{"summary": "x",}', /not valid JSON/],
		['missing summary', '{"findings":[]}', /wrong shape/],
		['blank summary', '{"summary":"  ","findings":[]}', /wrong shape/],
		[
			'bad severity',
			'{"summary":"x","findings":[{"path":"a","line":1,"severity":"high","body":"b"}]}',
			/wrong shape/
		],
		[
			'non-integer line',
			'{"summary":"x","findings":[{"path":"a","line":1.5,"severity":"must-fix","body":"b"}]}',
			/wrong shape/
		],
		[
			'line zero',
			'{"summary":"x","findings":[{"path":"a","line":0,"severity":"must-fix","body":"b"}]}',
			/wrong shape/
		]
	])('rejects %s', (_name, text, message) => {
		expect(() => parseReview(text)).toThrow(message);
	});
});

describe('parseDiffLines', () => {
	const lines = parseDiffLines(diff);

	it('records added and context lines by new line number', () => {
		expect([...(lines.get('src/a.ts') ?? [])]).toEqual([10, 11, 12, 13]);
	});

	it('skips deleted files', () => {
		expect(lines.has('gone.ts')).toBe(false);
	});

	it('records every line of a new file, including lines that start with ++', () => {
		expect([...(lines.get('src/new.ts') ?? [])]).toEqual([1, 2]);
	});

	it('handles several hunks in one file', () => {
		const multi = [
			'diff --git a/f b/f',
			'--- a/f',
			'+++ b/f',
			'@@ -1,1 +1,1 @@',
			'+a',
			'@@ -20,1 +30,2 @@',
			' b',
			'+c'
		].join('\n');
		expect([...(parseDiffLines(multi).get('f') ?? [])]).toEqual([1, 30, 31]);
	});

	it('ignores a no-newline marker', () => {
		const text = [
			'diff --git a/f b/f',
			'--- a/f',
			'+++ b/f',
			'@@ -1 +1 @@',
			'+a',
			'\\ No newline at end of file'
		].join('\n');
		expect([...(parseDiffLines(text).get('f') ?? [])]).toEqual([1]);
	});
});

describe('splitFindings', () => {
	it('keeps findings on diff lines inline and the rest loose', () => {
		const lines = parseDiffLines(diff);
		const onLine = finding({ line: 12 });
		const removedLine = finding({ line: 99 });
		const otherFile = finding({ path: 'src/other.ts', line: 1 });
		const { inline, loose } = splitFindings([onLine, removedLine, otherFile], lines);
		expect(inline).toEqual([onLine]);
		expect(loose).toEqual([removedLine, otherFile]);
	});
});

describe('buildBody and buildPayload', () => {
	it('groups findings under Must fix and Nice to have', () => {
		const body = buildBody(
			'Summary',
			[finding(), finding({ severity: 'nice-to-have', body: 'Rename.' })],
			[finding({ path: 'x.ts', line: 3, body: 'Elsewhere.' })]
		);
		expect(body).toBe(
			[
				'Summary',
				'**Must fix**\n- `src/a.ts:11` Broken when empty.\n- `x.ts:3` (not on a changed line) Elsewhere.',
				'**Nice to have**\n- `src/a.ts:11` Rename.'
			].join('\n\n')
		);
	});

	it('returns only the summary when there are no findings', () => {
		expect(buildBody('All good', [], [])).toBe('All good');
	});

	it('builds a COMMENT review on the head commit with inline comments only for diff lines', () => {
		const payload = buildPayload(
			{ summary: 'S', findings: [finding({ line: 11 }), finding({ line: 500 })] },
			parseDiffLines(diff),
			'abc123'
		);
		expect(payload.commit_id).toBe('abc123');
		expect(payload.event).toBe('COMMENT');
		expect(payload.comments).toEqual([
			{
				path: 'src/a.ts',
				line: 11,
				side: 'RIGHT',
				body: '**Must fix**\n\nBroken when empty.\nUse a guard.'
			}
		]);
		expect(payload.body).toContain('(not on a changed line)');
	});
});
