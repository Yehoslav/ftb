<script lang="ts">
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import MediaLibrary from './MediaLibrary.svelte';
	import { portal } from '$lib/actions/portal';

	interface Props {
		items: string[];
		label?: string;
		addLabel?: string;
		uploadContext?: string;
	}

	let {
		items = $bindable([]),
		label = '',
		addLabel = '+ Alege din bibliotecă',
		uploadContext = 'galerie'
	}: Props = $props();

	let open = $state(false);
	let dimensionsByUrl = $state<Record<string, { width: number | null; height: number | null }>>({});

	function addFromLibrary(
		media: Array<{ url: string; width: number | null; height: number | null }>
	) {
		const existente = new Set(items);
		for (const item of media) {
			dimensionsByUrl[item.url] = { width: item.width, height: item.height };
		}
		const noi = media
			.map((m) => m.url)
			.filter((url) => url && !existente.has(url));
		if (noi.length > 0) items = [...items, ...noi];
		open = false;
	}

	function removeAt(i: number) {
		items = items.filter((_, idx) => idx !== i);
	}

	function move(i: number, dir: -1 | 1) {
		const j = i + dir;
		if (j < 0 || j >= items.length) return;
		const copy = [...items];
		[copy[i], copy[j]] = [copy[j], copy[i]];
		items = copy;
	}

	$effect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') open = false;
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	});

	const rowBtn =
		'flex h-6 w-6 items-center justify-center rounded border border-bg-alt bg-white/90 text-xs text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40';
</script>

<div class="space-y-2">
	{#if label}
		<span class="mb-1.5 block text-sm font-medium text-text">{label}</span>
	{/if}

	{#if items.length > 0}
		<ul class="grid grid-cols-2 gap-2 sm:grid-cols-3" role="list">
			{#each items as url, i (url)}
				<li class="group relative overflow-hidden rounded-lg border border-bg-alt bg-bg-alt">
					<AtlasImage
						src={url}
						alt=""
						width={dimensionsByUrl[url]?.width}
						height={dimensionsByUrl[url]?.height}
						sizes="(max-width: 640px) 50vw, 33vw"
						class="aspect-[4/3] w-full object-cover"
						loading="lazy"
						fit="cover"
					/>
					<div class="absolute inset-x-1 top-1 flex items-start justify-between">
						<div class="flex flex-col gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
							<button
								type="button"
								class={rowBtn}
								title="Mută mai sus"
								aria-label={'Mută imaginea ' + (i + 1) + ' mai sus'}
								disabled={i === 0}
								onclick={() => move(i, -1)}
							>
								▲
							</button>
							<button
								type="button"
								class={rowBtn}
								title="Mută mai jos"
								aria-label={'Mută imaginea ' + (i + 1) + ' mai jos'}
								disabled={i === items.length - 1}
								onclick={() => move(i, 1)}
							>
								▼
							</button>
						</div>
						<button
							type="button"
							class="flex h-6 w-6 items-center justify-center rounded border border-cerry/40 bg-white/90 text-xs font-medium text-cerry opacity-0 transition-opacity hover:bg-cerry hover:text-white focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-cerry group-hover:opacity-100"
							title="Scoate imaginea"
							aria-label={'Scoate imaginea ' + (i + 1) + ' din galerie'}
							onclick={() => removeAt(i)}
						>
							✕
						</button>
					</div>
					<span
						class="absolute bottom-1 left-1 rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-white"
						aria-hidden="true"
					>
						{i + 1}
					</span>
				</li>
			{/each}
		</ul>
	{/if}

	<button
		type="button"
		onclick={() => (open = true)}
		class="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-bg-alt bg-bg px-3 py-2.5 text-sm font-medium text-text-muted transition-colors hover:border-blue hover:text-blue focus-visible:ring-2 focus-visible:ring-blue"
	>
		<i class="fa-regular fa-images" aria-hidden="true"></i>
		{addLabel}
	</button>
</div>

{#if open}
	<div
		use:portal
		class="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
		role="dialog"
		aria-modal="true"
		aria-label={label || 'Alege imagini din bibliotecă'}
		tabindex="-1"
	>
		<div class="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-5">
			<div class="mb-4 flex items-center justify-between gap-4">
				<h2 class="text-lg font-semibold text-text">Alege imagini din bibliotecă</h2>
				<button
					type="button"
					class="rounded-lg px-3 py-1.5 text-xl font-semibold leading-none text-text-muted hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
					aria-label="Închide"
					onclick={() => (open = false)}
				>
					×
				</button>
			</div>
			<MediaLibrary
				imageOnly
				multiple
				uploadContext={uploadContext}
				onPickMany={addFromLibrary}
			/>
		</div>
	</div>
{/if}
