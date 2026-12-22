import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const sentinels = [
	'mail_captured',
	'e2e-only-secret',
	'wireaway_e2e',
	'session-cookie',
	'/e2e/',
	'capture.e2e'
];

export const secretPatterns = [/\bre_[A-Za-z0-9]{20,}/, /GOCSPX-[A-Za-z0-9_-]{10,}/];

export type Finding = { file: string; match: string };

export function findInText(text: string) {
	const literal = sentinels.filter((sentinel) => text.includes(sentinel));
	const secrets = secretPatterns.flatMap((pattern) => pattern.exec(text)?.[0] ?? []);
	return [...literal, ...secrets];
}

function listFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const full = path.join(dir, name);
		return statSync(full).isDirectory() ? listFiles(full) : [full];
	});
}

export function scanDirectory(dir: string): Finding[] {
	return listFiles(dir).flatMap((file) =>
		findInText(readFileSync(file, 'latin1')).map((match) => ({
			file: path.relative(dir, file),
			match
		}))
	);
}

export function verdict(findings: Finding[], expected: string | undefined) {
	if (expected === undefined) {
		return findings.length === 0;
	}
	return findings.some((finding) => finding.match === expected);
}

if (import.meta.main) {
	const [dir, flag, expected] = process.argv.slice(2);
	if (!dir || (flag !== undefined && (flag !== '--expect' || !expected))) {
		console.error('Usage: build-clean.ts <dir> [--expect <sentinel>]');
		process.exit(2);
	}
	const findings = scanDirectory(dir);
	for (const finding of findings) {
		console.log(`${finding.match}  ${finding.file}`);
	}
	const ok = verdict(findings, expected);
	if (!ok) {
		console.error(
			expected === undefined
				? `${dir} contains test-only or secret markers.`
				: `${dir} does not contain ${expected}.`
		);
	}
	process.exit(ok ? 0 : 1);
}
