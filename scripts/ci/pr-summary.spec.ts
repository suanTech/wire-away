import { describe, expect, it } from 'vitest';
import {
	endMarker,
	parseSummary,
	renderBlock,
	startMarker,
	upsertVerifyBlock,
	type Summary
} from './pr-summary.ts';

const block = `${startMarker}\nnew\n${endMarker}`;

function summary(overrides: Partial<Summary> = {}): Summary {
	return {
		ok: true,
		run: 'abcdef1234567/1234567890-uuid',
		sha: 'abcdef1234567',
		problems: [],
		criteria: [
			{ id: 'A-1', issue: '7', projects: { phone: true, desktop: true, webkit: true } },
			{ id: 'B-2', issue: '7', projects: { phone: true, desktop: false, webkit: true } }
		],
		screenshots: { phone: 24, desktop: 25, webkit: 26 },
		probe: { failedAsExpected: true },
		...overrides
	};
}

describe('upsertVerifyBlock', () => {
	it('appends the block when there are no markers', () => {
		expect(upsertVerifyBlock('Closes #8', block)).toBe(`Closes #8\n\n${block}`);
	});

	it('uses just the block for an empty description', () => {
		expect(upsertVerifyBlock('', block)).toBe(block);
	});

	it('replaces an existing block and keeps the text around it byte for byte', () => {
		const before = ' lead \r\n\n';
		const after = '\n\ttrail $& $1 \n';
		const body = `${before}${startMarker}\nold\n${endMarker}${after}`;

		expect(upsertVerifyBlock(body, block)).toBe(`${before}${block}${after}`);
	});

	it('is stable when applied twice', () => {
		const once = upsertVerifyBlock('text', block);

		expect(upsertVerifyBlock(once, block)).toBe(once);
	});

	it.each([
		['a start without an end', `x ${startMarker} y`],
		['an end without a start', `x ${endMarker} y`],
		['reversed markers', `${endMarker} x ${startMarker}`],
		['two blocks', `${startMarker}a${endMarker} ${startMarker}b${endMarker}`],
		['two starts', `${startMarker}${startMarker}${endMarker}`]
	])('refuses %s', (_name, body) => {
		expect(() => upsertVerifyBlock(body, block)).toThrow('unbalanced or out of order');
	});
});

describe('renderBlock', () => {
	it('is wrapped in the markers', () => {
		const text = renderBlock(summary(), 'https://example.test/artifact');

		expect(text.startsWith(startMarker)).toBe(true);
		expect(text.endsWith(endMarker)).toBe(true);
	});

	it('marks a criterion per project and shows the failing project', () => {
		const text = renderBlock(summary(), '');

		expect(text).toContain('| A-1 | #7 | ✅ | ✅ | ✅ |');
		expect(text).toContain('| B-2 | #7 | ✅ | ❌ | ✅ |');
	});

	it('shows the short sha, the run id, screenshot counts and the artifact link', () => {
		const text = renderBlock(summary(), 'https://example.test/artifact');

		expect(text).toContain('abcdef1 · run 1234567890');
		expect(text).toContain('phone 390×844: 24 · desktop 1360×900: 25 · webkit 390×844: 26');
		expect(text).toContain('[Evidence report (14 days)](https://example.test/artifact)');
	});

	it('says so when the probe did not behave and when there is no artifact', () => {
		const text = renderBlock(summary({ probe: { failedAsExpected: false } }), '');

		expect(text).toContain('did not fail as expected');
		expect(text).toContain('No evidence report was uploaded.');
	});

	it('lists each problem', () => {
		expect(renderBlock(summary({ problems: ['one broke'] }), '')).toContain('Problem: one broke');
	});

	it('survives being written into a description and read back', () => {
		const text = renderBlock(summary(), '');

		expect(upsertVerifyBlock(`intro\n\n${text}`, text)).toBe(`intro\n\n${text}`);
	});
});

describe('parseSummary', () => {
	it('accepts a well-formed summary', () => {
		expect(parseSummary(JSON.parse(JSON.stringify(summary())))).toStrictEqual(summary());
	});

	it.each([
		['not an object', 'text'],
		['no ok flag', { ...summary(), ok: 'yes' }],
		['a run that is a path', { ...summary(), run: '../../x' }],
		['a sha with markup', { ...summary(), sha: '<img src=x>' }],
		[
			'a criterion id with markup',
			{ ...summary(), criteria: [{ ...summary().criteria[0], id: '<b>' }] }
		],
		['negative screenshots', { ...summary(), screenshots: { phone: -1, desktop: 1, webkit: 1 } }],
		['problems that are not strings', { ...summary(), problems: [1] }]
	])('refuses %s', (_name, raw) => {
		expect(() => parseSummary(raw)).toThrow('summary.json');
	});

	it('keeps an untrusted problem from closing the block or adding markup', () => {
		const hostile = `x\n${endMarker}<script>|`;
		const text = renderBlock(summary({ problems: [hostile] }), '');

		expect(text.split(endMarker)).toHaveLength(2);
		expect(text).not.toContain('<script>');
		expect(text).toContain('Problem: x &#60;!-- verify:end --&#62;');
	});
});
