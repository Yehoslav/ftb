<script lang="ts">
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import MediaLibrary from './MediaLibrary.svelte';
	import { portal } from '$lib/actions/portal';

	interface Props {
		url?: string | null;
		alt?: string | null;
		width?: number | null;
		height?: number | null;
		showAlt?: boolean;
		label?: string;
		emptyLabel?: string;
		uploadContext?: string;
	}

	let {
		url = $bindable(''),
		alt = $bindable(''),
		width = $bindable(null),
		height = $bindable(null),
		showAlt = false,
		label = '',
		emptyLabel = 'Alege o imagine…',
		uploadContext = 'biblioteca'
	}: Props = $props();

	let open = $state(false);

	function onPick(item: { url: string; alt: string; width: number | null; height: number | null }) {
		url = item.url;
		width = item.width;
		height = item.height;
		if (!alt) alt = item.alt;
		open = false;
	}

	$effect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') open = false;
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	});
</script>

<div class="space-y-3">
	{#if label}
		<span class="mb-1.5 block text-sm font-medium text-text">{label}</span>
	{/if}

	{#if url}
		<AtlasImage
			src={url ?? ''}
			alt={alt ?? ''}
			{width}
			{height}
			sizes="(max-width: 768px) 100vw, 768px"
			class="aspect-video w-full rounded-lg border border-bg-alt object-cover"
			fit="cover"
		/>
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				onclick={() => (open = true)}
				class="rounded-lg border border-bg-alt bg-white px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
			>
				Schimbă imaginea
			</button>
			<button
				type="button"
				onclick={() => {
					url = '';
					width = null;
					height = null;
				}}
				class="rounded-lg border border-cerry/40 bg-white px-3 py-1.5 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
			>
				Scoate imaginea
			</button>
		</div>
		{#if showAlt}
			<div>
				<label for="pick-alt" class="mb-1.5 block text-sm font-medium text-text">Text alternativ</label>
				<input
					id="pick-alt"
					type="text"
					bind:value={alt}
					class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
			</div>
		{/if}
	{:else}
		<button
			type="button"
			onclick={() => (open = true)}
			class="flex min-h-28 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-bg-alt bg-bg text-sm font-medium text-text-muted transition-colors hover:border-blue hover:text-blue focus-visible:ring-2 focus-visible:ring-blue"
		>
			<i class="fa-regular fa-image" aria-hidden="true"></i>
			{emptyLabel}
		</button>
	{/if}
</div>

{#if open}
	<div
		use:portal
		class="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
		role="dialog"
		aria-modal="true"
		aria-label={label || 'Alege imagine din bibliotecă'}
		tabindex="-1"
	>
		<div class="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-5">
			<div class="mb-4 flex items-center justify-between gap-4">
				<h2 class="text-lg font-semibold text-text">{label || 'Alege o imagine'}</h2>
				<button
					type="button"
					class="rounded-lg px-3 py-1.5 text-xl font-semibold leading-none text-text-muted hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
					aria-label="Închide"
					onclick={() => (open = false)}
				>
					×
				</button>
			</div>
			<MediaLibrary imageOnly uploadContext={uploadContext} onPick={onPick} />
		</div>
	</div>
{/if}
