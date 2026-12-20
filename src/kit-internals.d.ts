declare module '*/runtime/server/page/actions.js' {
	const handleActionRequest: (
		event: unknown,
		state: unknown,
		server: unknown
	) => Promise<{ type: string; location: string }>;
	export { handleActionRequest as handle_action_request };
}
