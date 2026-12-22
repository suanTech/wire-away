<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		gap?: 'xs' | 's' | 'm' | 'l';
		align?: 'start' | 'center';
		justify?: 'start' | 'between' | 'end';
		wrap?: boolean;
		children: Snippet;
	};

	let { gap = 'm', align = 'center', justify = 'start', wrap = false, children }: Props = $props();
</script>

<div class={[gap, align, justify, { wrap }]}>{@render children()}</div>

<style>
	div {
		display: flex;
		min-width: 0;
	}
	.wrap {
		flex-wrap: wrap;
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
	.between {
		justify-content: space-between;
	}
	.end {
		justify-content: flex-end;
	}
</style>
