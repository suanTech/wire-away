export function initialsOf(name: string, email: string) {
	const words = name.trim().split(/\s+/).filter(Boolean);
	const first = words[0];
	const last = words[words.length - 1];
	if (first === undefined || last === undefined) {
		return email.slice(0, 2).toUpperCase();
	}
	if (words.length === 1) {
		return first.slice(0, 2).toUpperCase();
	}
	return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}
