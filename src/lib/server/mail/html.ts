const entities: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;'
};

export function escapeHtml(value: string) {
	return value.replace(/[&<>"']/g, (char) => entities[char] ?? char);
}

export function html(strings: TemplateStringsArray, ...values: string[]) {
	return strings.reduce(
		(result, part, index) => result + part + escapeHtml(values[index] ?? ''),
		''
	);
}
