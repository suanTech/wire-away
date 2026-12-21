<script lang="ts">
	import '@fontsource/ibm-plex-sans/400.css';
	import '@fontsource/ibm-plex-sans/500.css';
	import '@fontsource/ibm-plex-sans/600.css';
	import '@fontsource/ibm-plex-sans-condensed/500.css';
	import '@fontsource/ibm-plex-sans-condensed/600.css';
	import '@fontsource/ibm-plex-mono/400.css';
	import '@fontsource/ibm-plex-mono/500.css';
	import '@fontsource/ibm-plex-mono/600.css';
	import './tokens.css';
</script>

<style>
	:global(*) {
		box-sizing: border-box;
	}
	:global(html) {
		-webkit-text-size-adjust: 100%;
		-webkit-tap-highlight-color: transparent;
		min-height: 100%;
		background-color: var(--paper);
		background-image:
			linear-gradient(var(--grid) 1px, transparent 1px),
			linear-gradient(90deg, var(--grid) 1px, transparent 1px);
		background-size: 32px 32px;
		background-position: -1px -1px;
		background-attachment: fixed;
	}
	:global(body) {
		margin: 0;
		min-height: 100dvh;
		background: transparent;
		color: var(--ink);
		font: 15px/1.5 var(--f-text);
		-webkit-font-smoothing: antialiased;
	}
	:global(button, input, select, textarea) {
		font: inherit;
		color: inherit;
	}
	:global(a) {
		color: inherit;
	}
	:global(:focus-visible) {
		outline: 2px solid var(--amber);
		outline-offset: 2px;
	}
</style>
