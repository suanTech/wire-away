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

const twins: Record<string, string> = { phone: 'webkit', webkit: 'phone', desktop: 'phone' };

export function differsFromTwin(link: string, project: string) {
	const twin = twins[project];
	if (twin === undefined) {
		return false;
	}
	const other = link.replace(`/${project}/`, `/${twin}/`);
	if (other === link || !fs.existsSync(fileURLToPath(other))) {
		return false;
	}
	return !fs.readFileSync(fileURLToPath(link)).equals(fs.readFileSync(fileURLToPath(other)));
}
