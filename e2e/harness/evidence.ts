import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { proofDir } from '../env.ts';

export function reportUrl(suite: string) {
	return pathToFileURL(path.join(proofDir, '..', suite, 'index.html')).href;
}

export function fileSize(base: string, href: string | null) {
	return href === null ? 0 : fs.readFileSync(new URL(href, base)).length;
}

export function differsFromDesktop(link: string, project: string) {
	const twin = link.replace(`/${project}/`, '/desktop/');
	if (project === 'desktop' || !fs.existsSync(fileURLToPath(twin))) {
		return true;
	}
	return !fs.readFileSync(fileURLToPath(link)).equals(fs.readFileSync(fileURLToPath(twin)));
}
