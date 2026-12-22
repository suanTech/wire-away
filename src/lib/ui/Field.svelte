<script lang="ts">
	type Props = {
		name: string;
		label: string;
		type?: 'text' | 'email';
		value?: string;
		error?: string | undefined;
		autocomplete?: 'email' | 'off';
		required?: boolean;
	};

	let {
		name,
		label,
		type = 'text',
		value = '',
		error,
		autocomplete = 'off',
		required = false
	}: Props = $props();

	const errorId = $props.id();
</script>

<label>
	{label}
	<input
		{name}
		{type}
		{value}
		{autocomplete}
		{required}
		aria-invalid={error === undefined ? undefined : 'true'}
		aria-describedby={error === undefined ? undefined : errorId}
	/>
	{#if error !== undefined}
		<span id={errorId} role="alert">{error}</span>
	{/if}
</label>

<style>
	label {
		font-size: 13px;
		font-weight: 500;
		display: grid;
		gap: 6px;
	}
	input {
		width: 100%;
		min-height: 44px;
		padding: 10px 12px;
		border: 1px solid var(--line-strong);
		border-radius: 3px;
		background: var(--paper);
		font-size: 16px;
		font-weight: 400;
		transition:
			border-color 0.15s,
			box-shadow 0.15s;
	}
	input:focus {
		outline: none;
		border-color: var(--ink);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--amber) 35%, transparent);
	}
	input[aria-invalid='true'] {
		border-color: var(--need);
	}
	span {
		color: var(--need);
		font-weight: 400;
	}
</style>
