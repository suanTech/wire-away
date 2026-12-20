<script lang="ts">
	type Props = {
		name: string;
		label: string;
		value?: string;
		options: { value: string; label: string }[];
		error?: string | undefined;
	};

	let { name, label, value = '', options, error }: Props = $props();

	const errorId = $props.id();
</script>

<label>
	{label}
	<select
		{name}
		{value}
		aria-invalid={error === undefined ? undefined : 'true'}
		aria-describedby={error === undefined ? undefined : errorId}
	>
		{#each options as option (option.value)}
			<option value={option.value}>{option.label}</option>
		{/each}
	</select>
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
	select {
		width: 100%;
		min-height: 44px;
		padding: 10px 12px;
		border: 1px solid var(--line-strong);
		border-radius: 3px;
		background: var(--paper);
		font-size: 16px;
		font-weight: 400;
	}
	select:focus {
		outline: none;
		border-color: var(--ink);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--amber) 35%, transparent);
	}
	select[aria-invalid='true'] {
		border-color: var(--need);
	}
	span {
		color: var(--need);
		font-weight: 400;
	}
</style>
