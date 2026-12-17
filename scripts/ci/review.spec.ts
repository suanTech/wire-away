import { describe, expect, it } from 'vitest';
import {
	BLOCK_START,
	BLOCK_END,
	buildBlock,
	breaksVoice,
	buildPlan,
	capFindings,
	dropExisting,
	parseDiffLines,
	parseExistingComments,
	parseReview,
	replaceBlock,
	sanitiseFinding,
	splitFindings,
	toInlineComment,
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

const meta = {
	confidence: 4,
	confidenceReason: 'Small change with tests.',
	keyPoints: ['Adds a guard for empty input.', 'Moves parsing into one place.'],
	files: [{ path: 'src/a.ts', change: 'Adds the guard' }]
};

const finding = (over: Partial<Finding> = {}): Finding => ({
	path: 'src/a.ts',
	line: 11,
	priority: 'P1',
	category: 'Bug',
	body: 'Breaks when the list is empty.',
	fixText: 'Return early when it is empty.',
	...over
});

describe('parseReview', () => {
	const valid = { ...meta, findings: [finding()] };

	it('parses plain JSON', () => {
		expect(parseReview(JSON.stringify(valid))).toStrictEqual({ ...valid, diagram: undefined });
	});

	it('parses JSON inside a code fence with chatter around it', () => {
		const text = `Here you go\n\`\`\`json\n${JSON.stringify(valid)}\n\`\`\`\nDone`;
		expect(parseReview(text).findings).toStrictEqual(valid.findings);
	});

	it('accepts an empty findings list', () => {
		expect(
			parseReview(JSON.stringify({ ...meta, confidence: 5, findings: [] })).findings
		).toStrictEqual([]);
	});

	it('keeps a valid diagram and drops an invalid one', () => {
		const ok = parseReview(JSON.stringify({ ...valid, diagram: 'sequenceDiagram\n  A->>B: hi' }));
		expect(ok.diagram).toBe('sequenceDiagram\n  A->>B: hi');
		const flow = parseReview(
			JSON.stringify({ ...valid, diagram: '%%{init: {}}%%\nflowchart TD\n A-->B' })
		);
		expect(flow.diagram).toContain('flowchart TD');
		for (const bad of ['', '   ', 'hello world', '```mermaid\nflowchart TD\n```']) {
			expect(parseReview(JSON.stringify({ ...valid, diagram: bad })).diagram).toBeUndefined();
		}
	});

	const finding1 = { path: 'a', line: 1, priority: 'P1', category: 'Bug', body: 'b', fixText: 'f' };
	it.each([
		['empty text', '', /No JSON object/],
		['no braces', 'nothing here', /No JSON object/],
		['broken JSON body', '{"keyPoints": [],}', /not valid JSON/],
		[
			'missing confidence',
			JSON.stringify({ ...meta, confidence: undefined, findings: [] }),
			/wrong shape/
		],
		[
			'confidence out of range',
			JSON.stringify({ ...meta, confidence: 6, findings: [] }),
			/wrong shape/
		],
		['no key points', JSON.stringify({ ...meta, keyPoints: [], findings: [] }), /wrong shape/],
		[
			'blank reason',
			JSON.stringify({ ...meta, confidenceReason: ' ', findings: [] }),
			/wrong shape/
		],
		[
			'bad priority',
			JSON.stringify({ ...meta, findings: [{ ...finding1, priority: 'P4' }] }),
			/wrong shape/
		],
		[
			'bad category',
			JSON.stringify({ ...meta, findings: [{ ...finding1, category: 'Style' }] }),
			/wrong shape/
		],
		[
			'low confidence with no findings and no gaps',
			JSON.stringify({ ...meta, confidence: 3, findings: [] }),
			/gaps/
		],
		[
			'low confidence with empty gaps',
			JSON.stringify({ ...meta, confidence: 3, gaps: [], findings: [] }),
			/gaps/
		],
		[
			'non-integer line',
			JSON.stringify({ ...meta, findings: [{ ...finding1, line: 1.5 }] }),
			/wrong shape/
		],
		['line zero', JSON.stringify({ ...meta, findings: [{ ...finding1, line: 0 }] }), /wrong shape/],
		[
			'finding without a fix',
			JSON.stringify({ ...meta, findings: [{ ...finding1, fixText: undefined }] }),
			/suggestion or a fixText/
		],
		[
			'finding with a blank fix',
			JSON.stringify({ ...meta, findings: [{ ...finding1, fixText: ' ', suggestion: '  ' }] }),
			/suggestion or a fixText/
		]
	])('rejects %s', (_name, text, message) => {
		expect(() => parseReview(text)).toThrow(message);
	});

	it('accepts a suggestion alone as the fix', () => {
		const f = { ...finding1, fixText: undefined, suggestion: 'x' };
		expect(parseReview(JSON.stringify({ ...meta, findings: [f] })).findings).toHaveLength(1);
	});
});

describe('parseDiffLines', () => {
	const lines = parseDiffLines(diff);

	it('records added and context lines by new line number', () => {
		expect([...(lines.get('src/a.ts') ?? [])]).toStrictEqual([10, 11, 12, 13]);
	});

	it('skips deleted files', () => {
		expect(lines.has('gone.ts')).toBe(false);
	});

	it('records every line of a new file, including lines that start with ++', () => {
		expect([...(lines.get('src/new.ts') ?? [])]).toStrictEqual([1, 2]);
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
		expect([...(parseDiffLines(multi).get('f') ?? [])]).toStrictEqual([1, 30, 31]);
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
		expect([...(parseDiffLines(text).get('f') ?? [])]).toStrictEqual([1]);
	});
});

describe('splitFindings', () => {
	it('keeps findings on diff lines inline and the rest loose', () => {
		const lines = parseDiffLines(diff);
		const onLine = finding({ line: 12 });
		const removedLine = finding({ line: 99 });
		const otherFile = finding({ path: 'src/other.ts', line: 1 });
		const { inline, loose } = splitFindings([onLine, removedLine, otherFile], lines);
		expect(inline).toStrictEqual([onLine]);
		expect(loose).toStrictEqual([removedLine, otherFile]);
	});
});

describe('dedupe and caps', () => {
	it('parses existing comments from JSON lines and skips ones without a line', () => {
		const text = '{"path":"a.ts","line":3,"body":"x"}\n\n{"path":"b.ts","line":null}\n';
		expect(parseExistingComments(text)).toStrictEqual([{ path: 'a.ts', line: 3 }]);
	});

	it('drops findings on the same path and line as an existing comment', () => {
		const kept = dropExisting(
			[finding({ line: 11 }), finding({ line: 12 })],
			[{ path: 'src/a.ts', line: 11 }]
		);
		expect(kept.map((f) => f.line)).toStrictEqual([12]);
	});

	const priorityAt = (i: number): Finding['priority'] => {
		if (i < 2) {
			return 'P3';
		}
		return i < 4 ? 'P2' : 'P1';
	};

	it('keeps P1 first, then P2, then P3, and counts the rest', () => {
		const many = Array.from({ length: 10 }, (_, i) =>
			finding({ line: i + 1, priority: priorityAt(i) })
		);
		const { kept, omitted } = capFindings(many);
		expect(kept).toHaveLength(8);
		expect(kept.map((f) => f.priority)).toStrictEqual([
			'P1',
			'P1',
			'P1',
			'P1',
			'P1',
			'P1',
			'P2',
			'P2'
		]);
		expect(omitted).toBe(2);
	});
});

describe('PR description block', () => {
	const review = { ...meta, diagram: undefined, findings: [] };
	const block = buildBlock(review, [], { omitted: 0, hasFindings: true });

	it('lists heading, confidence, key points and the files table in order', () => {
		const order = [
			`${BLOCK_START}\n### AI review`,
			'**Confidence: 4/5**\nSmall change with tests.',
			'**Key points**\n\n- Adds a guard for empty input.\n- Moves parsing into one place.',
			'**Important files changed**\n\n| File | Change |\n| --- | --- |\n| `src/a.ts` | Adds the guard |',
			BLOCK_END
		];
		let at = -1;
		for (const part of order) {
			const next = block.indexOf(part);
			expect(next).toBeGreaterThan(at);
			at = next;
		}
	});

	it('includes a mermaid diagram between key points and files when given', () => {
		const text = buildBlock({ ...review, diagram: 'flowchart TD\n A-->B' }, [], {
			omitted: 0,
			hasFindings: true
		});
		expect(text).toContain('```mermaid\nflowchart TD\n A-->B\n```');
		expect(text.indexOf('```mermaid')).toBeGreaterThan(text.indexOf('**Key points**'));
		expect(text.indexOf('```mermaid')).toBeLessThan(text.indexOf('**Important files changed**'));
	});

	it('has no diagram section when none is given', () => {
		expect(block).not.toContain('mermaid');
	});

	it('caps key points at six', () => {
		const keyPoints = Array.from({ length: 9 }, (_, i) => `Point ${String(i)}.`);
		const text = buildBlock({ ...review, keyPoints }, [], { omitted: 0, hasFindings: true });
		expect(text).toContain('Point 5.');
		expect(text).not.toContain('Point 6.');
	});

	it('escapes pipes, flattens newlines and caps the table rows', () => {
		const files = Array.from({ length: 12 }, (_, i) => ({
			path: `f${String(i)}.ts`,
			change: 'a | b\nc'
		}));
		const text = buildBlock({ ...review, files }, [], { omitted: 0, hasFindings: true });
		expect(text).toContain('| `f0.ts` | a \\| b c |');
		expect(text).not.toContain('f10.ts');
	});

	it('leaves out the table when there are no files', () => {
		expect(
			buildBlock({ ...review, files: [] }, [], { omitted: 0, hasFindings: true })
		).not.toContain('| File |');
	});

	it('says nothing needs changing when there are no findings', () => {
		expect(buildBlock(review, [], { omitted: 0, hasFindings: false })).toContain(
			'Nothing worth changing before merge.'
		);
		expect(block).not.toContain('Nothing worth changing');
	});

	it('appends when there is no block, keeping the existing text', () => {
		expect(replaceBlock('Intro text', block)).toBe(`Intro text\n\n${block}\n`);
		expect(replaceBlock('', block)).toBe(`${block}\n`);
	});

	it('replaces an existing block and leaves the rest untouched', () => {
		const old = buildBlock({ ...review, confidenceReason: 'Old.' }, [], {
			omitted: 0,
			hasFindings: true
		});
		expect(replaceBlock(`Before\n\n${old}\n\nAfter`, block)).toBe(`Before\n\n${block}\n\nAfter`);
	});

	it('lists unanchored findings with their fix, and the omitted count', () => {
		const text = buildBlock(
			review,
			[
				finding({ path: 'x.ts', line: 3, body: 'Does this handle zero rows?' }),
				finding({
					path: 'y.ts',
					line: 4,
					body: 'Off by one.',
					fixText: undefined,
					suggestion: 'a + 1'
				})
			],
			{ omitted: 2, hasFindings: true }
		);
		expect(text).toContain(
			'- `x.ts` line 3: P1 · Bug: Does this handle zero rows? Fix: Return early when it is empty.'
		);
		expect(text).toContain('- `y.ts` line 4: P1 · Bug: Off by one. Fix: Replace with `a + 1`.');
		expect(text).toContain('- 2 more lower-priority notes were left out.');
	});
});

describe('labels and confidence details', () => {
	const review = { ...meta, diagram: undefined, findings: [] };

	it('puts the script-rendered label on the first line of an inline comment', () => {
		const lines = new Map([['src/a.ts', new Set([11])]]);
		const comment = toInlineComment(
			finding({ priority: 'P2', category: 'Test', body: 'No test covers it.' }),
			lines
		);
		expect(comment.body.startsWith('**P2 · Test**\n\nNo test covers it.\n\nFix: ')).toBe(true);
	});

	it('renders gaps and a tally under the confidence line', () => {
		const text = buildBlock(
			{ ...review, confidence: 3, gaps: ['No test for the empty case.'] },
			[],
			{
				omitted: 0,
				hasFindings: true,
				tally: '2 P1, 1 P2'
			}
		);
		expect(text).toContain(
			'**Confidence: 3/5**\nSmall change with tests.\n2 P1, 1 P2\n- No test for the empty case.'
		);
	});

	it('adds a tally of the kept findings to the description', () => {
		const lines = new Map([['src/a.ts', new Set([11, 12, 13])]]);
		const plan = buildPlan(
			{
				...review,
				confidence: 3,
				findings: [
					finding({ line: 11 }),
					finding({ line: 12 }),
					finding({ line: 13, priority: 'P2' })
				]
			},
			lines,
			'abc',
			[]
		);
		expect(plan.block).toContain('2 P1, 1 P2');
	});

	it('keeps the label bold only on the comment and plain in the description list', () => {
		const plan = buildPlan(
			{ ...review, confidence: 3, findings: [finding({ line: 99, category: 'Data' })] },
			new Map(),
			'abc',
			[]
		);
		expect(plan.block).toContain('line 99: P1 · Data: Breaks when the list is empty.');
		expect(plan.block).not.toContain('**P1');
	});
});

describe('buildPlan', () => {
	const lines = parseDiffLines(diff);
	const review = { ...meta, diagram: undefined };

	it('posts inline comments with an empty review body and only the comment text', () => {
		const plan = buildPlan(
			{ ...review, findings: [finding({ line: 11 }), finding({ line: 500 })] },
			lines,
			'abc123',
			[]
		);
		expect(plan.review?.commit_id).toBe('abc123');
		expect(plan.review?.event).toBe('COMMENT');
		expect(plan.review?.body).toBe('');
		expect(plan.review?.comments).toStrictEqual([
			{
				path: 'src/a.ts',
				line: 11,
				side: 'RIGHT',
				body: '**P1 · Bug**\n\nBreaks when the list is empty.\n\nFix: Return early when it is empty.'
			}
		]);
		expect(plan.review?.comments[0]?.body).not.toContain('src/a.ts');
		expect(plan.block).toContain('`src/a.ts` line 500');
	});

	it('posts no review when there are no findings but still builds the block', () => {
		const plan = buildPlan({ ...review, findings: [] }, lines, 'abc', []);
		expect(plan.review).toBeNull();
		expect(plan.block).toContain('Nothing worth changing before merge.');
	});

	it('posts no review when every finding repeats an existing comment', () => {
		const plan = buildPlan({ ...review, findings: [finding({ line: 11 })] }, lines, 'abc', [
			{ path: 'src/a.ts', line: 11 }
		]);
		expect(plan.review).toBeNull();
	});
});

describe('suggestions and ranges', () => {
	const lines = parseDiffLines(diff);
	const withSuggestion = (over: Partial<Finding>) =>
		finding({ fixText: undefined, suggestion: 'const x = 1;', ...over });

	it('renders a suggestion block for a single line instead of fix text', () => {
		const c = toInlineComment(withSuggestion({ line: 11 }), lines);
		expect(c.body).toBe(
			'**P1 · Bug**\n\nBreaks when the list is empty.\n\n```suggestion\nconst x = 1;\n```'
		);
		expect(c.start_line).toBeUndefined();
	});

	it('prefers the suggestion when both are given', () => {
		const c = toInlineComment(withSuggestion({ line: 11, fixText: 'Do it.' }), lines);
		expect(c.body).toContain('```suggestion');
		expect(c.body).not.toContain('Fix:');
	});

	it('renders fix text when there is no suggestion', () => {
		const c = toInlineComment(finding({ line: 11 }), lines);
		expect(c.body).toBe(
			'**P1 · Bug**\n\nBreaks when the list is empty.\n\nFix: Return early when it is empty.'
		);
	});

	it('uses start_line for a range inside the diff', () => {
		const c = toInlineComment(
			withSuggestion({ startLine: 10, line: 12, suggestion: 'a\nb' }),
			lines
		);
		expect(c.start_line).toBe(10);
		expect(c.start_side).toBe('RIGHT');
		expect(c.line).toBe(12);
		expect(c.body).toContain('```suggestion\na\nb\n```');
	});

	it('falls back to fix text when the range leaves the diff', () => {
		const c = toInlineComment(withSuggestion({ startLine: 5, line: 12, fixText: 'Do it.' }), lines);
		expect(c.start_line).toBeUndefined();
		expect(c.body).toBe('**P1 · Bug**\n\nBreaks when the list is empty.\n\nFix: Do it.');
	});

	it('keeps the comment without a fix when the range is bad and there is no fix text', () => {
		const c = toInlineComment(withSuggestion({ startLine: 5, line: 12 }), lines);
		expect(c.body).toBe('**P1 · Bug**\n\nBreaks when the list is empty.');
	});

	it('drops a reversed range', () => {
		const c = toInlineComment(withSuggestion({ startLine: 13, line: 11 }), lines);
		expect(c.body).not.toContain('suggestion');
	});

	it('uses the fix text when the suggestion is only whitespace', () => {
		const c = toInlineComment(
			withSuggestion({ line: 11, suggestion: ' \n\t', fixText: 'Do it.' }),
			lines
		);
		expect(c.body).toBe('**P1 · Bug**\n\nBreaks when the list is empty.\n\nFix: Do it.');
		expect(c.body).not.toContain('suggestion');
	});

	it('drops a suggestion that contains a code fence', () => {
		const c = toInlineComment(withSuggestion({ line: 11, suggestion: '```' }), lines);
		expect(c.body).not.toContain('suggestion');
	});
});

describe('closing line and voice guard', () => {
	const lines = parseDiffLines(diff);
	const review = { ...meta, diagram: undefined };

	it('does not claim nothing needs changing while earlier comments are still open', () => {
		const plan = buildPlan({ ...review, findings: [finding({ line: 11 })] }, lines, 'abc', [
			{ path: 'src/a.ts', line: 11 }
		]);
		expect(plan.block).not.toContain('Nothing worth changing');
	});

	it('says nothing needs changing only when there are no new and no open comments', () => {
		expect(buildPlan({ ...review, findings: [] }, lines, 'abc', []).block).toContain(
			'Nothing worth changing'
		);
		expect(
			buildPlan({ ...review, findings: [] }, lines, 'abc', [{ path: 'x', line: 1 }]).block
		).not.toContain('Nothing worth changing');
	});

	it('turns em dashes and spaced double hyphens into a plain hyphen', () => {
		const clean = sanitiseFinding(
			finding({
				body: 'Breaks here \u2014 on empty input -- always.',
				fixText: 'Guard\u2014early.'
			})
		);
		expect(clean.body).toBe('Breaks here - on empty input - always.');
		expect(clean.fixText).toBe('Guard - early.');
		expect(breaksVoice(clean)).toBe(false);
	});

	it('leaves code spans alone when sanitising', () => {
		const clean = sanitiseFinding(
			finding({ body: 'Use `a -- b` \u2014 not `x\u2014y`.', fixText: 'Run `p -- q` -- now.' })
		);
		expect(clean.body).toBe('Use `a -- b` - not `x\u2014y`.');
		expect(clean.fixText).toBe('Run `p -- q` - now.');
	});

	it.each([
		['a glob', 'Match `src/**/*.ts` only.'],
		['an enum value', 'Allow `must-fix` and `Nice to have` values.'],
		['a heading-like span', 'Use `## x` here.']
	])('does not demote a comment for %s inside code', (_, body) => {
		expect(breaksVoice(finding({ body, fixText: 'Keep `**x**` as is.' }))).toBe(false);
	});

	it('posts a sanitised em dash comment inline', () => {
		const plan = buildPlan(
			{ ...review, findings: [finding({ line: 11, body: 'Empty list \u2014 breaks.' })] },
			lines,
			'abc',
			[]
		);
		expect(plan.review?.comments[0]?.body).toContain('Empty list - breaks.');
	});

	it.each([
		['bold', '**Important** it breaks.'],
		['a heading', '## Problem\nIt breaks.'],
		['Must fix', 'Must fix: it breaks.'],
		['Nice to have', 'Nice to have, rename it.'],
		['nit:', 'nit: rename it.'],
		['the path and line', 'src/a.ts:11 breaks.'],
		['a bare double hyphen', 'Use the--flag here.']
	])('rejects %s in the body', (_, body) => {
		expect(breaksVoice(finding({ line: 11, body }))).toBe(true);
	});

	it('rejects a bad fix text too', () => {
		expect(breaksVoice(finding({ fixText: '**Do** it.' }))).toBe(true);
	});

	it('allows double hyphens and dashes inside code spans', () => {
		expect(breaksVoice(finding({ body: 'Run `pnpm --filter x` first.' }))).toBe(false);
	});

	it('keeps a clean finding as is', () => {
		expect(breaksVoice(finding())).toBe(false);
	});

	it('strips labels, headings, locations and double hyphens from loose findings', () => {
		const plan = buildPlan(
			{
				...review,
				findings: [
					finding({
						line: 11,
						body: 'Must fix: **bad** at src/a.ts:11 -- run `x --y`.',
						fixText: 'Nice to have, rename it.'
					})
				]
			},
			lines,
			'abc',
			[]
		);
		expect(plan.block).toContain(
			'`src/a.ts` line 11: P1 · Bug: bad at this line - run `x --y`. Fix: rename it.'
		);
	});

	it('moves a rejected finding to the description list instead of an inline comment', () => {
		const plan = buildPlan(
			{
				...review,
				findings: [
					finding({ line: 11, body: '**Bad** voice.' }),
					finding({ line: 12, body: 'Fine one.' })
				]
			},
			lines,
			'abc',
			[]
		);
		expect(plan.review?.comments.map((c) => c.line)).toStrictEqual([12]);
		expect(plan.block).toContain('`src/a.ts` line 11: P1 · Bug: Bad voice.');
		expect(plan.block).not.toContain('**Bad**');
	});
});
