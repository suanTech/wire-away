import { z } from 'zod';

const text = z.string().trim().min(1);

const PRIORITIES = ['P1', 'P2', 'P3'] as const;
const CATEGORIES = ['Bug', 'Security', 'Data', 'Test', 'Performance', 'Maintainability'] as const;

const findingSchema = z
	.object({
		path: z.string().min(1),
		line: z.number().int().positive(),
		startLine: z.number().int().positive().optional(),
		priority: z.enum(PRIORITIES),
		category: z.enum(CATEGORIES),
		body: text,
		suggestion: z.string().optional(),
		fixText: z.string().trim().optional()
	})
	.refine((f) => Boolean(f.suggestion?.trim()) || Boolean(f.fixText), {
		error: 'each finding needs a suggestion or a fixText',
		path: ['fix']
	});

const reviewSchema = z
	.object({
		confidence: z.number().int().min(1).max(5),
		confidenceReason: text,
		gaps: z.array(text).optional(),
		keyPoints: z.array(text).min(1),
		diagram: z.string().optional(),
		files: z.array(z.object({ path: text, change: text })),
		findings: z.array(findingSchema)
	})
	.refine((r) => r.confidence === 5 || r.findings.length > 0 || (r.gaps?.length ?? 0) > 0, {
		error: 'confidence below 5 needs at least one finding or a non-empty gaps list',
		path: ['gaps']
	});

const existingSchema = z.object({
	path: z.string(),
	line: z.number().int().nullable()
});

export type Review = z.infer<typeof reviewSchema>;
export type Finding = Review['findings'][number];
const MAX_KEY_POINTS = 6;

const DIAGRAM_KEYWORDS = [
	'sequenceDiagram',
	'flowchart',
	'graph',
	'classDiagram',
	'stateDiagram',
	'erDiagram',
	'journey',
	'gantt',
	'pie'
];

function cleanDiagram(source: string | undefined) {
	if (source === undefined || source.includes('```')) {
		return undefined;
	}
	const trimmed = source.trim();
	const first = trimmed.split('\n').find((l) => l.trim() !== '' && !l.trim().startsWith('%%'));
	if (!first) {
		return undefined;
	}
	const keyword = first.trim().split(/[\s;]/)[0] ?? '';
	return DIAGRAM_KEYWORDS.includes(keyword) ? trimmed : undefined;
}
export type DiffLines = Map<string, Set<number>>;

export type InlineComment = {
	path: string;
	line: number;
	side: 'RIGHT';
	body: string;
	start_line?: number;
	start_side?: 'RIGHT';
};
export type ExistingComment = { path: string; line: number };

const MAX_COMMENTS = 8;
const MAX_FILES = 10;
export const BLOCK_START = '<!-- ai-review:start -->';
export const BLOCK_END = '<!-- ai-review:end -->';

export function parseReview(text: string): Review {
	const start = text.indexOf('{');
	const end = text.lastIndexOf('}');
	if (start === -1 || end < start) {
		throw new Error('No JSON object found in the review output');
	}
	let raw: unknown;
	try {
		raw = JSON.parse(text.slice(start, end + 1));
	} catch (error) {
		throw new Error(
			`Review output is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
			{ cause: error }
		);
	}
	const result = reviewSchema.safeParse(raw);
	if (!result.success) {
		throw new Error(`Review JSON has the wrong shape: ${z.prettifyError(result.error)}`);
	}
	return { ...result.data, diagram: cleanDiagram(result.data.diagram) };
}

function unquote(path: string) {
	return path.startsWith('"') && path.endsWith('"') ? path.slice(1, -1) : path;
}

function openTarget(files: DiffLines, target: string) {
	if (target === '/dev/null') {
		return null;
	}
	const path = target.startsWith('b/') ? target.slice(2) : target;
	const lines = files.get(path) ?? new Set<number>();
	files.set(path, lines);
	return lines;
}

export function parseDiffLines(diff: string): DiffLines {
	const files: DiffLines = new Map();
	let current: Set<number> | null = null;
	let next = 0;
	let inHunk = false;
	for (const line of diff.split('\n')) {
		if (line.startsWith('diff --git ')) {
			current = null;
			inHunk = false;
			continue;
		}
		if (!inHunk && line.startsWith('+++ ')) {
			current = openTarget(files, unquote(line.slice(4)));
			continue;
		}
		const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
		if (hunk) {
			next = Number(hunk[1]);
			inHunk = true;
			continue;
		}
		if (!inHunk || !current) {
			continue;
		}
		if (line.startsWith('+') || line.startsWith(' ')) {
			current.add(next);
			next += 1;
		}
	}
	return files;
}

export function parseExistingComments(text: string): ExistingComment[] {
	const comments: ExistingComment[] = [];
	for (const line of text.split('\n')) {
		if (!line.trim()) {
			continue;
		}
		const parsed = existingSchema.safeParse(JSON.parse(line));
		if (parsed.success && parsed.data.line !== null) {
			comments.push({ path: parsed.data.path, line: parsed.data.line });
		}
	}
	return comments;
}

export function dropExisting(findings: Finding[], existing: ExistingComment[]) {
	const seen = new Set(existing.map((c) => `${c.path}:${String(c.line)}`));
	return findings.filter((f) => !seen.has(`${f.path}:${String(f.line)}`));
}

export function splitFindings(findings: Finding[], diffLines: DiffLines) {
	const inline: Finding[] = [];
	const loose: Finding[] = [];
	for (const finding of findings) {
		if (diffLines.get(finding.path)?.has(finding.line)) {
			inline.push(finding);
		} else {
			loose.push(finding);
		}
	}
	return { inline, loose };
}

const BOLD = /\*\*/;
const HEADING = /^ {0,3}#{1,6}\s/m;
const SEVERITY_LABEL = /\bmust[ -]fix\b|\bnice[ -]to[ -]have\b|\bnit:/i;
const CODE_SPAN = /`[^`]*`/g;

function mapProse(value: string, transform: (prose: string) => string) {
	return value
		.split(/(`[^`]*`)/)
		.map((part, index) => (index % 2 === 1 ? part : transform(part)))
		.join('');
}

function sanitiseText(value: string) {
	return mapProse(value, (prose) => prose.replace(/\s*—\s*/g, ' - ').replace(/\s--\s/g, ' - '));
}

export function sanitiseFinding(finding: Finding): Finding {
	return {
		...finding,
		body: sanitiseText(finding.body),
		fixText: finding.fixText === undefined ? undefined : sanitiseText(finding.fixText)
	};
}

export function breaksVoice(finding: Finding) {
	const location = `${finding.path}:${String(finding.line)}`;
	return [finding.body, finding.fixText ?? ''].some((value) => {
		const prose = value.replace(CODE_SPAN, '');
		return (
			BOLD.test(prose) ||
			HEADING.test(prose) ||
			SEVERITY_LABEL.test(prose) ||
			value.includes(location) ||
			prose.includes('--') ||
			prose.includes('—')
		);
	});
}

const labelOf = (finding: Finding) => `${finding.priority} · ${finding.category}`;

function tallyOf(findings: Finding[]) {
	return PRIORITIES.map((priority) => {
		const count = findings.filter((f) => f.priority === priority).length;
		return count > 0 ? `${String(count)} ${priority}` : '';
	})
		.filter(Boolean)
		.join(', ');
}

export function capFindings(findings: Finding[]) {
	const ranked = PRIORITIES.flatMap((priority) => findings.filter((f) => f.priority === priority));
	return {
		kept: ranked.slice(0, MAX_COMMENTS),
		omitted: Math.max(0, ranked.length - MAX_COMMENTS)
	};
}

function rangeInDiff(finding: Finding, diffLines: DiffLines) {
	const lines = diffLines.get(finding.path);
	if (!lines) {
		return false;
	}
	const start = finding.startLine ?? finding.line;
	if (start > finding.line) {
		return false;
	}
	for (let n = start; n <= finding.line; n += 1) {
		if (!lines.has(n)) {
			return false;
		}
	}
	return true;
}

function fixBlock(finding: Finding, rangeOk: boolean) {
	const suggestionOk =
		finding.suggestion !== undefined &&
		finding.suggestion.trim() !== '' &&
		!finding.suggestion.includes('```') &&
		(finding.startLine === undefined || rangeOk);
	if (suggestionOk) {
		return `\`\`\`suggestion\n${finding.suggestion ?? ''}\n\`\`\``;
	}
	return finding.fixText ? `Fix: ${finding.fixText}` : '';
}

export function toInlineComment(finding: Finding, diffLines: DiffLines): InlineComment {
	const rangeOk = finding.startLine !== undefined && rangeInDiff(finding, diffLines);
	const fix = fixBlock(finding, rangeOk);
	const comment: InlineComment = {
		path: finding.path,
		line: finding.line,
		side: 'RIGHT',
		body: [`**${labelOf(finding)}**`, finding.body, fix].filter(Boolean).join('\n\n')
	};
	if (rangeOk && finding.startLine !== undefined && finding.startLine !== finding.line) {
		comment.start_line = finding.startLine;
		comment.start_side = 'RIGHT';
	}
	return comment;
}

function plainText(text: string) {
	return text
		.split(/(`[^`]*`)/)
		.map((part, index) =>
			index % 2 === 1
				? part
				: part
						.replace(/\*\*/g, '')
						.replace(/^ {0,3}#{1,6}\s+/gm, '')
						.replace(/\b(?:must[ -]fix|nice[ -]to[ -]have)\b[:,]?\s*/gi, '')
						.replace(/\bnit:\s*/gi, '')
						.replace(/\s*(?:--|—)\s*/g, ' - ')
		)
		.join('')
		.trim();
}

function cell(text: string) {
	return text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
}

function looseFix(finding: Finding) {
	if (finding.fixText) {
		return finding.fixText;
	}
	const replacement = (finding.suggestion ?? '').trim().replace(/\s+/g, ' ');
	return replacement ? `Replace with \`${replacement}\`.` : '';
}

type BlockOptions = { omitted: number; hasFindings: boolean; tally?: string };

function confidenceSection(review: Review, tally: string) {
	const lines = [`**Confidence: ${String(review.confidence)}/5**`, review.confidenceReason];
	if (tally) {
		lines.push(tally);
	}
	for (const gap of review.gaps ?? []) {
		lines.push(`- ${cell(gap)}`);
	}
	return lines.join('\n');
}

export function buildBlock(review: Review, loose: Finding[], options: BlockOptions) {
	const { omitted, hasFindings, tally = '' } = options;
	const parts = [confidenceSection(review, tally)];
	const points = review.keyPoints.slice(0, MAX_KEY_POINTS).map((p) => `- ${cell(p)}`);
	parts.push(['**Key points**', '', ...points].join('\n'));
	if (review.diagram) {
		parts.push(`\`\`\`mermaid\n${review.diagram}\n\`\`\``);
	}
	const files = review.files.slice(0, MAX_FILES);
	if (files.length > 0) {
		const rows = files.map((f) => `| \`${cell(f.path)}\` | ${cell(f.change)} |`);
		parts.push(
			['**Important files changed**', '', '| File | Change |', '| --- | --- |', ...rows].join('\n')
		);
	}
	const notes = loose.map((f) => {
		const fix = looseFix(f);
		const body = cell(
			plainText(f.body)
				.split(`${f.path}:${String(f.line)}`)
				.join('this line')
		);
		return `- \`${f.path}\` line ${String(f.line)}: ${labelOf(f)}: ${body}${fix ? ` Fix: ${cell(plainText(fix))}` : ''}`;
	});
	if (omitted > 0) {
		notes.push(
			`- ${String(omitted)} more lower-priority ${omitted === 1 ? 'note was' : 'notes were'} left out.`
		);
	}
	if (notes.length > 0) {
		parts.push(notes.join('\n'));
	}
	if (!hasFindings) {
		parts.push('Nothing worth changing before merge.');
	}
	return `${BLOCK_START}\n### AI review\n\n${parts.join('\n\n')}\n${BLOCK_END}`;
}

export function replaceBlock(body: string, block: string) {
	const start = body.indexOf(BLOCK_START);
	const end = body.indexOf(BLOCK_END);
	if (start !== -1 && end > start) {
		return body.slice(0, start) + block + body.slice(end + BLOCK_END.length);
	}
	const trimmed = body.trimEnd();
	return trimmed ? `${trimmed}\n\n${block}\n` : `${block}\n`;
}

export function buildPlan(
	review: Review,
	diffLines: DiffLines,
	headSha: string,
	existing: ExistingComment[]
) {
	const fresh = dropExisting(review.findings, existing).map(sanitiseFinding);
	const { kept, omitted } = capFindings(fresh);
	const rejected = kept.filter(breaksVoice);
	const { inline, loose } = splitFindings(
		kept.filter((f) => !breaksVoice(f)),
		diffLines
	);
	loose.push(...rejected);
	return {
		block: buildBlock(review, loose, {
			omitted,
			hasFindings: fresh.length > 0 || existing.length > 0,
			tally: tallyOf(kept)
		}),
		review:
			inline.length > 0
				? {
						commit_id: headSha,
						event: 'COMMENT' as const,
						body: '',
						comments: inline.map((f) => toInlineComment(f, diffLines))
					}
				: null
	};
}
