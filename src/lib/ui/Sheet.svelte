<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import type { Snippet } from 'svelte';

	type Props = {
		kicker: string;
		title: string;
		closeHref: ResolvedPathname;
		children: Snippet;
		footer?: Snippet;
	};

	let { kicker, title, closeHref, children, footer }: Props = $props();

	const headingId = $props.id();
	let heading: HTMLElement | undefined = $state();
	let closeLink: HTMLAnchorElement | undefined = $state();

	$effect(() => {
		heading?.focus();
		const previous = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = previous;
		};
	});

	function closeOnEscape(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			closeLink?.click();
		}
	}
</script>

<svelte:window onkeydown={closeOnEscape} />

<a class="scrim" href={closeHref} aria-label="Close" tabindex="-1"></a>
<dialog open aria-labelledby={headingId}>
	<div class="head">
		<div>
			<div class="kicker">{kicker}</div>
			<h2 id={headingId} tabindex="-1" bind:this={heading}>{title}</h2>
		</div>
		<a class="close" href={closeHref} aria-label="Close" bind:this={closeLink}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
		</a>
	</div>
	<div class="body">{@render children()}</div>
	{#if footer}
		<div class="foot">{@render footer()}</div>
	{/if}
</dialog>

<style>
	.scrim {
		position: fixed;
		inset: 0;
		z-index: 60;
		background: rgba(18, 26, 43, 0.38);
		animation: fade 0.25s;
	}
	dialog {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		top: auto;
		z-index: 61;
		margin: 0;
		padding: 0;
		border: 0;
		width: auto;
		max-width: none;
		color: var(--ink);
		background: var(--surface);
		border-radius: 12px 12px 0 0;
		max-height: 88dvh;
		display: flex;
		flex-direction: column;
		box-shadow: 0 -10px 40px -10px rgba(0, 0, 0, 0.25);
		animation: rise 0.35s var(--ease);
	}
	dialog::before {
		content: '';
		width: 36px;
		height: 4px;
		border-radius: 2px;
		background: var(--line-strong);
		margin: 8px auto 0;
		flex: none;
	}
	.head {
		padding: 16px 16px 4px;
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 12px;
	}
	.kicker {
		font: 12px var(--f-mono);
		color: var(--pencil);
	}
	h2 {
		font: 600 20px/1.2 var(--f-title);
		margin: 4px 0 0;
	}
	h2:focus {
		outline: none;
	}
	.close {
		width: 44px;
		height: 44px;
		display: inline-grid;
		place-items: center;
		border-radius: 3px;
		color: var(--ink);
		flex: none;
	}
	.close:hover {
		background: color-mix(in srgb, var(--ink) 6%, transparent);
	}
	svg {
		width: 20px;
		height: 20px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.body {
		padding: 8px 16px 16px;
		overflow-y: auto;
		font-size: 14px;
	}
	.foot {
		padding: 12px 16px calc(12px + var(--safe-b));
		border-top: 1px solid var(--line);
		display: flex;
		gap: 10px;
	}
	.foot > :global(*) {
		flex: 1;
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
	@keyframes rise {
		from {
			transform: translateY(100%);
		}
		to {
			transform: none;
		}
	}
	@media (min-width: 640px) {
		dialog {
			left: 50%;
			right: auto;
			bottom: auto;
			top: 50%;
			width: min(480px, calc(100vw - 48px));
			border-radius: 6px;
			transform: translate(-50%, -50%);
			animation: pop 0.3s var(--ease);
		}
		dialog::before {
			display: none;
		}
		@keyframes pop {
			from {
				transform: translate(-50%, -46%);
				opacity: 0;
			}
			to {
				transform: translate(-50%, -50%);
				opacity: 1;
			}
		}
	}
</style>
