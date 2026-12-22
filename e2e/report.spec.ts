import type { Page, TestInfo } from '@playwright/test';
import { differsFromTwin, fileSize, reportUrl } from './harness/evidence.ts';
import { expect, test } from './proof.ts';

function rowFor(page: Page, info: TestInfo) {
	return page
		.getByRole('row')
		.filter({ has: page.getByRole('cell', { name: info.project.name, exact: true }) });
}

test('HARNESS-1 follow the browser evidence', async ({ page, prove }, info) => {
	await page.goto(reportUrl('app'));
	const rows = rowFor(page, info);
	await prove('Every criterion for this project is checked and has evidence', async () => {
		await expect(rows.first()).toBeVisible();
		await expect(rows.filter({ hasText: '☐' })).toHaveCount(0);
		await expect(rows.getByRole('link').first()).toBeVisible();
	});
	const links = await rows
		.getByRole('link')
		.evaluateAll((anchors) => anchors.map((anchor) => (anchor as HTMLAnchorElement).href));
	const screenshots = links.filter((link) => link.endsWith('.png'));
	await prove(
		'Every screenshot opens at this project viewport and differs from its twin for the same step',
		async () => {
			const { width, height } = info.project.use.viewport ?? { width: 0, height: 0 };
			for (const link of screenshots) {
				const response = await page.goto(link);
				expect(response?.ok()).toBeTruthy();
				const size = await page
					.getByRole('img')
					.evaluate((img) => [
						(img as HTMLImageElement).naturalWidth,
						(img as HTMLImageElement).naturalHeight
					]);
				expect(size).toEqual([width, height]);
				expect(differsFromTwin(link, info.project.name)).toBe(true);
			}
		}
	);
});

test('HARNESS-2 inspect a real failed assertion', async ({ page, prove }, info) => {
	await page.goto(reportUrl('probe'));
	const row = rowFor(page, info).filter({ hasText: 'PROBE-1' });
	await prove('The wrong heading stays unchecked with a failure trace and screenshot', async () => {
		await expect(row).toContainText('☐');
		await expect(row).toContainText('KNOWN_BAD_PROBE');
		for (const name of ['Failure trace', 'Failure screenshot']) {
			const href = await row.getByRole('link', { name }).getAttribute('href');
			expect(fileSize(page.url(), href)).toBeGreaterThan(100);
		}
	});
});
