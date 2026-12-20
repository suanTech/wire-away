<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import type { Snippet } from 'svelte';

	type Props = {
		variant?: 'primary' | 'ghost' | 'text' | 'google';
		size?: 'm' | 's';
		block?: boolean;
		type?: 'button' | 'submit';
		href?: ResolvedPathname;
		disabled?: boolean;
		children: Snippet;
	};

	let {
		variant = 'primary',
		size = 'm',
		block = false,
		type = 'button',
		href,
		disabled = false,
		children
	}: Props = $props();
</script>

{#if href !== undefined}
	<a {href} class={[variant, size, { block }]}>{@render children()}</a>
{:else}
	<button {type} {disabled} class={[variant, size, { block }]}>{@render children()}</button>
{/if}

<style>
	a,
	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 16px;
		border-radius: 3px;
		border: 1px solid transparent;
		background: none;
		font-weight: 500;
		font-size: 15px;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		transition:
			background 0.15s,
			border-color 0.15s,
			transform 0.15s var(--ease),
			opacity 0.15s;
	}
	a:active,
	button:active {
		transform: translateY(1px);
	}
	.block {
		width: 100%;
	}
	.s {
		min-height: 36px;
		padding: 0 12px;
		font-size: 14px;
	}
	.primary {
		background: var(--primary);
		color: var(--primary-fg);
	}
	.primary:hover {
		background: color-mix(in srgb, var(--primary) 88%, var(--paper));
	}
	.primary:disabled {
		opacity: 0.35;
		cursor: not-allowed;
		transform: none;
	}
	.ghost {
		border-color: var(--line-strong);
		background: var(--surface);
	}
	.ghost:hover {
		border-color: var(--ink);
	}
	.text {
		padding: 0 10px;
		color: var(--pencil);
	}
	.text:hover {
		color: var(--ink);
	}
	.google {
		width: 100%;
		min-height: 52px;
		background: var(--surface);
		border-color: var(--line-strong);
		font-size: 16px;
	}
	.google:hover {
		border-color: var(--ink);
	}
</style>
