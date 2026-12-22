import { describe, expect, it } from 'vitest';
import {
	checkCriteria,
	checkIds,
	compareCriteria,
	linkedIssues,
	parseChecklist,
	scopeToIssue,
	stripVerifyBlock
} from './criteria.ts';

describe('parseChecklist', () => {
	it('reads ticked and unticked lines and trims the text', () => {
		expect(
			parseChecklist('intro\n- [ ] **A-1** first  \n- [x] **BB-22** second\r\nnot a line')
		).toStrictEqual({
			'A-1': 'first',
			'BB-22': 'second'
		});
	});

	it.each([
		'- [ ] **a-1** lower',
		'- [ ] **A-1**no space',
		'  - [ ] **A-1** indented',
		'- [ ] A-1 plain',
		'- [ ] **A-1** '
	])('ignores %j', (line) => {
		expect(parseChecklist(line)).toStrictEqual({});
	});
});

describe('stripVerifyBlock', () => {
	it('removes the block and its markers but nothing else', () => {
		const body = 'before #1\n<!-- verify:start -->\n| #9 |\n<!-- verify:end -->\nafter #2';
		expect(stripVerifyBlock(body)).toBe('before #1\n\nafter #2');
	});
});

describe('linkedIssues', () => {
	it('lists issue numbers outside the verify block only', () => {
		const body =
			'Closes #8\nCriteria: #12\n<!-- verify:start -->\n| SIGNIN-1 | #12 | #99 |\n<!-- verify:end -->';
		expect(linkedIssues(body)).toStrictEqual(['8', '12']);
	});
});

describe('compareCriteria', () => {
	it('accepts identical sets', () => {
		expect(compareCriteria('5', { 'A-1': 'x' }, { 'A-1': 'x' })).toStrictEqual([]);
	});

	it('reports changed, missing and extra criteria', () => {
		const problems = compareCriteria(
			'5',
			{ 'A-1': 'new text', 'A-2': 'only live' },
			{ 'A-1': 'old text', 'A-3': 'only mirror' }
		);
		expect(problems).toHaveLength(3);
		expect(problems.join('\n')).toContain('A-1 text differs');
		expect(problems.join('\n')).toContain('A-2 is in the issue');
		expect(problems.join('\n')).toContain('A-3 is in e2e/criteria.json');
	});
});

describe('checkIds', () => {
	it('rejects malformed and duplicated IDs', () => {
		const problems = checkIds({ '1': { 'A-1': 'x', bad: 'y' }, '2': { 'A-1': 'z' } });
		expect(problems).toStrictEqual([
			'#1: bad is not a valid criterion ID',
			'A-1 appears in both #1 and #2'
		]);
	});
});

describe('checkCriteria', () => {
	const bodies: Record<string, string> = {
		'5': '- [ ] **A-1** one\n- [ ] **A-2** two',
		'8': 'No checklist here'
	};
	const fetchBody = (issue: string) => bodies[issue] ?? '';

	it('passes when the mirror matches and a linked plain issue is skipped', () => {
		expect(
			checkCriteria({ '5': { 'A-1': 'one', 'A-2': 'two' } }, 'Closes #8', fetchBody)
		).toStrictEqual([]);
	});

	it('fails on drift in a mirrored issue', () => {
		expect(checkCriteria({ '5': { 'A-1': 'one' } }, '', fetchBody)).toHaveLength(1);
	});

	it('fails on a linked issue with a checklist that is not mirrored', () => {
		expect(checkCriteria({}, 'Criteria: #5', fetchBody)).toHaveLength(2);
	});

	it('fails on a mirrored issue whose checklist is gone', () => {
		expect(checkCriteria({ '8': { 'A-1': 'one' } }, '', fetchBody)).toHaveLength(1);
	});

	it('does not follow issue numbers inside the verify block', () => {
		const body = 'Criteria: #5\n<!-- verify:start -->\n#5 #99\n<!-- verify:end -->';
		const seen: string[] = [];
		checkCriteria({ '5': { 'A-1': 'one', 'A-2': 'two' } }, body, (issue) => {
			seen.push(issue);
			return fetchBody(issue);
		});
		expect(seen).toStrictEqual(['5']);
	});
});

describe('scopeToIssue', () => {
	const criteria = { '16': { 'A-1': 'one' }, '17': { 'B-1': 'two' } };

	it('keeps only the edited issue when the mirror lists it', () => {
		expect(scopeToIssue(criteria, 17)).toStrictEqual({ '17': { 'B-1': 'two' } });
	});

	it('returns nothing for an issue the mirror does not list', () => {
		expect(scopeToIssue(criteria, 99)).toBeUndefined();
	});

	it('does not match on a prefix of the number', () => {
		expect(scopeToIssue(criteria, 1)).toBeUndefined();
	});
});
