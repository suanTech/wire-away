import type { Linter } from 'eslint';

export const styling: Linter.Config = {
	files: ['src/**/*.{svelte,ts,js}'],
	ignores: ['src/lib/ui/**', 'src/lib/server/mail/invite-email.ts'],
	rules: { 'local/no-styling-outside-ui': 'error' }
};
