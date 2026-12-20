<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		tone?: 'need' | 'info';
		title?: string;
		children: Snippet;
	};

	let { tone = 'info', title, children }: Props = $props();
</script>

<div class={tone} role={tone === 'need' ? 'alert' : 'status'}>
	{#if title !== undefined}<b>{title}</b>{/if}{@render children()}
</div>

<style>
	div {
		padding: 14px 16px;
		border-radius: 4px;
		color: var(--ink);
		font-size: 14px;
	}
	.need {
		background: var(--need-bg);
	}
	b {
		margin-right: 0.35em;
	}
	.need b {
		color: var(--need);
	}
	.info {
		background: var(--done-bg);
	}
	.info b {
		color: var(--done);
	}
</style>
