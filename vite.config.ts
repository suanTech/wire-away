import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

const env = loadEnv('test', process.cwd(), '');

export default defineConfig(({ mode }) => ({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: adapter({ out: mode === 'e2e' ? 'build-e2e' : 'build' })
		})
	],
	resolve:
		mode === 'e2e' ? { alias: { '#lib/server/mail/capture.ts': './e2e/app/capture.e2e.ts' } } : {},
	test: {
		expect: { requireAssertions: true },
		testTimeout: 20_000,
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: [
						'src/**/*.{test,spec}.{js,ts}',
						'eslint/**/*.{test,spec}.{js,ts}',
						'scripts/ci/**/*.{test,spec}.{js,ts}',
						'e2e/db/**/*.test.ts',
						'e2e/harness/**/*.test.ts'
					],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}', '**/*.pg.spec.ts'],
					provide: { testDatabaseUrl: env.TEST_DATABASE_URL ?? '', ci: env.CI === 'true' }
				}
			},
			{
				extends: './vite.config.ts',
				test: {
					name: 'postgres',
					environment: 'node',
					include: env.STRYKER_MUTATOR_WORKER === undefined ? ['src/**/*.pg.spec.ts'] : [],
					fileParallelism: false,
					provide: { testDatabaseUrl: env.TEST_DATABASE_URL ?? '', ci: env.CI === 'true' }
				}
			}
		]
	}
}));
