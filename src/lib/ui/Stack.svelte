<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		gap?: 'xs' | 's' | 'm' | 'l';
		align?: 'start' | 'center' | 'stretch';
		children: Snippet;
	};

	let { gap = 'm', align = 'stretch', children }: Props = $props();
</script>

<div class={[gap, align]}>{@render children()}</div>

<style>
	div {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.xs {
		gap: 6px;
	}
	.s {
		gap: 10px;
	}
	.m {
		gap: 12px;
	}
	.l {
		gap: 16px;
	}
	.start {
		align-items: flex-start;
	}
	.center {
		align-items: center;
	}
	.stretch {
		align-items: stretch;
	}
</style>
