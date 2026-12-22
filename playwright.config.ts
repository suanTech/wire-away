import { defineConfig } from '@playwright/test';
import { previewUrl, proofCapture } from './e2e/env.ts';

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

export default defineConfig({
	testDir: 'e2e',
	testMatch: '*.spec.ts',
	retries: 0,
	forbidOnly: true,
	workers: 2,
	timeout: 35_000,
	expect: { timeout: 4500 },
	use: {
		...(previewUrl === '' ? {} : { baseURL: previewUrl }),
		trace: proofCapture ? 'retain-on-failure' : 'off',
		screenshot: proofCapture ? 'only-on-failure' : 'off',
		reducedMotion: 'reduce'
	},
	projects: [
		{ name: 'phone', use: { browserName: 'chromium', ...phone } },
		{ name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1360, height: 900 } } },
		{ name: 'webkit', use: { browserName: 'webkit', ...phone } }
	]
});
