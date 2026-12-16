import { z } from 'zod';

export const reviewSchema = z.object({
	summary: z.string().trim().min(1),
	findings: z.array(
		z.object({
			path: z.string().min(1),
			line: z.number().int().positive(),
			severity: z.enum(['must-fix', 'nice-to-have']),
			body: z.string().trim().min(1)
		})
	)
});

export type Review = z.infer<typeof reviewSchema>;
export type Finding = Review['findings'][number];
export type DiffLines = Map<string, Set<number>>;

export type InlineComment = { path: string; line: number; side: 'RIGHT'; body: string };

const SEVERITY_LABEL = { 'must-fix': 'Must fix', 'nice-to-have': 'Nice to have' } as const;

export function parseReview(text: string): Review {
	const start = text.indexOf('{');
	const end = text.lastIndexOf('}');
	if (start === -1 || end < start) throw new Error('No JSON object found in the review output');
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
	return result.data;
}

function unquote(path: string) {
	return path.startsWith('"') && path.endsWith('"') ? path.slice(1, -1) : path;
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
			const target = unquote(line.slice(4));
			if (target === '/dev/null') {
				current = null;
			} else {
				const path = target.startsWith('b/') ? target.slice(2) : target;
				current = files.get(path) ?? new Set<number>();
				files.set(path, current);
			}
			continue;
		}
		const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
		if (hunk) {
			next = Number(hunk[1]);
			inHunk = true;
			continue;
		}
		if (!inHunk || !current) continue;
		if (line.startsWith('+') || line.startsWith(' ')) {
			current.add(next);
			next += 1;
		}
	}
	return files;
}

export function splitFindings(findings: Finding[], diffLines: DiffLines) {
	const inline: Finding[] = [];
	const loose: Finding[] = [];
	for (const finding of findings) {
		if (diffLines.get(finding.path)?.has(finding.line)) inline.push(finding);
		else loose.push(finding);
	}
	return { inline, loose };
}

export function toInlineComment(finding: Finding): InlineComment {
	return {
		path: finding.path,
		line: finding.line,
		side: 'RIGHT',
		body: `**${SEVERITY_LABEL[finding.severity]}**\n\n${finding.body}`
	};
}

export function buildBody(summary: string, inline: Finding[], loose: Finding[]) {
	const sections: string[] = [summary];
	for (const severity of ['must-fix', 'nice-to-have'] as const) {
		const lines: string[] = [];
		for (const finding of inline.filter((f) => f.severity === severity)) {
			const firstLine = finding.body.split('\n')[0];
			lines.push(`- \`${finding.path}:${String(finding.line)}\` ${firstLine}`);
		}
		for (const finding of loose.filter((f) => f.severity === severity)) {
			lines.push(
				`- \`${finding.path}:${String(finding.line)}\` (not on a changed line) ${finding.body}`
			);
		}
		if (lines.length > 0) sections.push(`**${SEVERITY_LABEL[severity]}**\n${lines.join('\n')}`);
	}
	return sections.join('\n\n');
}

export function buildPayload(review: Review, diffLines: DiffLines, headSha: string) {
	const { inline, loose } = splitFindings(review.findings, diffLines);
	return {
		commit_id: headSha,
		event: 'COMMENT' as const,
		body: buildBody(review.summary, inline, loose),
		comments: inline.map(toInlineComment)
	};
}
