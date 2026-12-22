<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		tone?: 'need' | 'done' | 'quiet' | 'wait';
		children: Snippet;
	};

	let { tone = 'quiet', children }: Props = $props();
</script>

<span class={tone}>
	{#if tone !== 'quiet'}<i></i>{/if}
	{@render children()}
</span>

<style>
	span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 2px 9px;
		border-radius: 99px;
		font: 500 12px var(--f-text);
		white-space: nowrap;
		border: 1px solid var(--line);
	}
	i {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: currentColor;
	}
	.need {
		color: var(--need);
		background: var(--need-bg);
		border-color: transparent;
	}
	.done {
		color: var(--done);
		background: var(--done-bg);
		border-color: transparent;
	}
	.quiet {
		color: var(--pencil);
	}
	.wait {
		color: var(--ink);
		border-color: var(--ink);
	}
	.wait i {
		background: none;
		border: 2px solid var(--amber);
		width: 9px;
		height: 9px;
	}
</style>
