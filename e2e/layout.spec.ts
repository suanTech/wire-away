import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const overflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const dialogOverhang = (page: Page) =>
	page.evaluate(() => {
		const box = document.querySelector('dialog')?.getBoundingClientRect();
		return box === undefined ? 0 : Math.max(-box.left, box.right - window.innerWidth);
	});

test('LAYOUT-1 no horizontal scroll', async ({ page, prove, seed }) => {
	await page.goto('/sign-in');
	await prove('The sign-in page fits the viewport width', async () => {
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		expect(await overflow(page)).toBeLessThanOrEqual(0);
	});
	const { approver, signIn } = await seed({ longNames: true });
	await signIn(approver);
	await page.goto('/');
	await prove('The home page fits the viewport width', async () => {
		await expect(page.getByRole('link', { name: 'Account' })).toBeVisible();
		expect(await overflow(page)).toBeLessThanOrEqual(0);
	});
	await page.goto('/?sheet=account');
	await prove('The account sheet fits the viewport width', async () => {
		await expect(page.getByRole('dialog', { name: approver.name })).toBeVisible();
		expect(await overflow(page)).toBeLessThanOrEqual(0);
		expect(await dialogOverhang(page)).toBeLessThanOrEqual(0);
	});
	await page.goto('/?sheet=members');
	await prove('The Members sheet fits the viewport width', async () => {
		await expect(page.getByRole('dialog', { name: 'Members' })).toBeVisible();
		expect(await overflow(page)).toBeLessThanOrEqual(0);
		expect(await dialogOverhang(page)).toBeLessThanOrEqual(0);
	});
});
