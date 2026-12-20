import { z } from 'zod';

export const emailSchema = z
	.string({ error: 'Enter an email address.' })
	.trim()
	.max(254, 'That email address is too long.')
	.pipe(z.email('Enter a valid email address.'));

export type ParsedForm<Output> =
	| { ok: true; data: Output }
	| { ok: false; errors: Record<string, string>; values: Record<string, string> };

function readValues(form: FormData) {
	const values: Record<string, string> = {};
	for (const [key, value] of form.entries()) {
		if (typeof value === 'string') {
			values[key] = value;
		}
	}
	return values;
}

export async function parseForm<Schema extends z.ZodType>(
	request: Request,
	schema: Schema,
	echo: readonly string[] = []
): Promise<ParsedForm<z.output<Schema>>> {
	const submitted = readValues(await request.formData());
	const result = schema.safeParse(submitted);
	if (result.success) {
		return { ok: true, data: result.data };
	}
	const errors: Record<string, string> = {};
	for (const issue of result.error.issues) {
		const field = String(issue.path[0] ?? 'form');
		errors[field] ??= issue.message;
	}
	const values: Record<string, string> = {};
	for (const field of echo) {
		const value = submitted[field];
		if (value !== undefined) {
			values[field] = value;
		}
	}
	return { ok: false, errors, values };
}
