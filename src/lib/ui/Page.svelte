<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<main>{@render children()}</main>

<style>
	main {
		max-width: 1280px;
		margin: 0 auto;
		padding: 20px 14px calc(96px + var(--safe-b));
	}
</style>
