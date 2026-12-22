import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	applyBlock,
	buildBlock,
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

	it('ignores a marker mentioned inside a sentence', () => {
		const body = `Remember the ${startMarker} and ${endMarker} markers.`;

		expect(upsertVerifyBlock(body, block)).toBe(`${body}\n\n${block}`);
	});

	it('ignores inline markers around a real block', () => {
		const body = `see ${startMarker} ${endMarker}\n${startMarker}\nold\n${endMarker}\ntail`;

		expect(upsertVerifyBlock(body, block)).toBe(`see ${startMarker} ${endMarker}\n${block}\ntail`);
	});

	it('handles CRLF line endings around the markers', () => {
		const body = `a\r\n${startMarker}\r\nold\r\n${endMarker}\r\nb`;

		expect(upsertVerifyBlock(body, block)).toBe(`a\r\n${block}\r\nb`);
	});

	it('tells the editor how to fix unbalanced markers', () => {
		expect(() => upsertVerifyBlock(`${startMarker}\nx`, block)).toThrow(
			'Put each verify marker alone on its own line'
		);
	});

	it.each([
		['a start without an end', `x\n${startMarker}\ny`],
		['an end without a start', `x\n${endMarker}\ny`],
		['reversed markers', `${endMarker}\nx\n${startMarker}`],
		['two blocks', `${startMarker}\na\n${endMarker}\n${startMarker}\nb\n${endMarker}`],
		['two starts', `${startMarker}\n${startMarker}\n${endMarker}`]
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

		expect(text).toContain('a probe did not fail as expected');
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

describe('headline', () => {
	it('is green only when the whole run is ok', () => {
		expect(renderBlock(summary(), '')).toContain('### ✅ Browser evidence');
	});

	it('is red when a phase failed even though every criterion passed', () => {
		const text = renderBlock(summary({ ok: false, problems: ['report suite failed'] }), '');

		expect(text).toContain('### ❌ Browser evidence');
		expect(text).not.toContain('### ✅');
	});
});

describe('buildBlock', () => {
	const head = 'abcdef1234567890abcdef1234567890abcdef12';
	let dir = '';

	function place(sha: string, content: unknown) {
		const folder = path.join(dir, sha, '1-run');
		fs.mkdirSync(folder, { recursive: true });
		fs.writeFileSync(path.join(folder, 'summary.json'), JSON.stringify(content));
	}

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-'));
	});

	afterEach(() => {
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('renders the summary recorded for the head sha', () => {
		place(head, summary({ sha: head, run: `${head}/1-run` }));

		expect(buildBlock(dir, head, '', 'success')).toContain('| A-1 | #7 |');
	});

	it('says there is no evidence when verify never produced an artifact', () => {
		const text = buildBlock(path.join(dir, 'missing'), head, '', 'skipped');

		expect(text).toContain('no evidence for abcdef1');
		expect(text).toContain('skipped');
		expect(text).toContain('### ❌');
		expect(text).not.toContain('| A-1 |');
	});

	it('does not show a summary recorded for another sha', () => {
		place('f'.repeat(40), summary({ sha: 'f'.repeat(40), run: `${'f'.repeat(40)}/1-run` }));

		expect(buildBlock(dir, head, '', 'success')).toContain('no evidence for abcdef1');
	});

	it('does not trust a summary whose own sha differs from its folder', () => {
		place(head, summary({ sha: 'f'.repeat(40), run: `${'f'.repeat(40)}/1-run` }));

		expect(buildBlock(dir, head, '', 'success')).toContain('no evidence for abcdef1');
	});

	it('reports a malformed summary instead of throwing', () => {
		place(head, { ok: true });

		expect(buildBlock(dir, head, '', 'failure')).toContain('no evidence for abcdef1');
	});

	it('replaces an older green table', () => {
		const old = renderBlock(summary(), '');
		const next = buildBlock(path.join(dir, 'missing'), head, '', 'failure');

		expect(upsertVerifyBlock(`intro\n\n${old}`, next)).not.toContain('| A-1 |');
	});

	it('refuses a head sha that is not a commit sha', () => {
		expect(() => buildBlock(dir, '../x', '', 'success')).toThrow('HEAD_SHA');
	});
});

describe('applyBlock', () => {
	function bodies(...versions: string[]) {
		const written: string[] = [];
		let reads = 0;
		return {
			written,
			reads: () => reads,
			read: () => versions[Math.min(reads++, versions.length - 1)] ?? '',
			write: (body: string) => written.push(body)
		};
	}

	it('writes once when the description did not change in between', () => {
		const run = bodies('text');
		applyBlock(run.read, run.write, block);

		expect(run.written).toStrictEqual([`text\n\n${block}`]);
	});

	it('retries once with the newer text when the text outside the block changed', () => {
		const run = bodies('text', 'text edited', 'text edited');
		applyBlock(run.read, run.write, block);

		expect(run.written).toStrictEqual([`text edited\n\n${block}`]);
	});

	it('gives up loudly when the description keeps changing', () => {
		const run = bodies('a', 'b', 'c', 'd');

		expect(() => {
			applyBlock(run.read, run.write, block);
		}).toThrow('kept changing');
		expect(run.written).toStrictEqual([]);
	});

	it('ignores a change inside the block itself', () => {
		const run = bodies(
			`x\n${startMarker}\nold\n${endMarker}`,
			`x\n${startMarker}\nother\n${endMarker}`
		);
		applyBlock(run.read, run.write, block);

		expect(run.written).toStrictEqual([`x\n${block}`]);
	});
});
