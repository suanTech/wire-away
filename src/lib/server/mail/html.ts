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

export class SafeHtml {
	readonly value: string;

	constructor(value: string) {
		this.value = value;
	}
}

function render(value: string | SafeHtml | undefined) {
	if (value === undefined) {
		return '';
	}
	return typeof value === 'string' ? escapeHtml(value) : value.value;
}

export function html(strings: TemplateStringsArray, ...values: (string | SafeHtml)[]) {
	return new SafeHtml(
		strings.reduce((result, part, index) => result + part + render(values[index]), '')
	);
}
