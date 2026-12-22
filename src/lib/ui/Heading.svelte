<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		level?: 1 | 2 | 3;
		size?: 'xl' | 'l' | 'm';
		children: Snippet;
	};

	let { level = 1, size = 'l', children }: Props = $props();
</script>

<svelte:element this={`h${String(level)}`} class={size}>{@render children()}</svelte:element>

<style>
	.xl {
		font: 600 34px/1.08 var(--f-title);
		letter-spacing: -0.01em;
		margin: 0;
	}
	.l {
		font: 600 28px/1.1 var(--f-title);
		letter-spacing: -0.01em;
		margin: 0;
	}
	.m {
		font: 600 20px/1.2 var(--f-title);
		margin: 0;
	}
</style>
