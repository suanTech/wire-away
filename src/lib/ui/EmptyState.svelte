<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, children }: { title: string; children: Snippet } = $props();
</script>

<div>
	<svg viewBox="0 0 72 24" aria-hidden="true">
		<path d="M0 12 H54" stroke="currentColor" stroke-width="2" />
		<circle cx="62" cy="12" r="6.5" fill="none" stroke="var(--amber)" stroke-width="2.4" />
	</svg>
	<b>{title}</b>
	{@render children()}
</div>

<style>
	div {
		text-align: center;
		padding: 40px 20px;
		color: var(--pencil);
		font-size: 14px;
	}
	svg {
		width: 72px;
		height: 24px;
		display: block;
		margin: 0 auto 14px;
	}
	b {
		display: block;
		color: var(--ink);
		font: 600 18px var(--f-title);
		margin-bottom: 4px;
	}
</style>
