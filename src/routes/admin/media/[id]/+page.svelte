<script lang="ts">
	import {
		ArrowLeft,
		Copy,
		ExternalLink,
		FileX2,
		Pin,
		PinOff,
		RefreshCw,
		RotateCcw,
		Save,
		Trash2,
		X
	} from '@lucide/svelte';
	import MediaThumbnail from '$lib/components/admin/MediaThumbnail.svelte';
	import { portal } from '$lib/actions/portal';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let copied = $state<string | null>(null);
	// svelte-ignore state_referenced_locally — one-time init din datele încărcate
	let userTags = $state<string[]>([...data.tags.user]);
	let tagInput = $state('');
	let tagError = $state('');
	let trashOpen = $state(false);
	let trashConfirmed = $state(false);
	let cancelTrashButton = $state<HTMLButtonElement>();

	function openTrash() {
		trashConfirmed = false;
		trashOpen = true;
	}

	function closeTrash() {
		trashOpen = false;
		trashConfirmed = false;
	}

	function addTag() {
		tagError = '';
		const candidates = tagInput
			.split(',')
			.map((value) => value.trim().toLocaleLowerCase('ro').replace(/\s+/g, '-'))
			.filter(Boolean);
		if (candidates.length === 0) return;

		for (const tag of candidates) {
			if (!/^[\p{L}\p{N}][\p{L}\p{N}-]{0,31}$/u.test(tag)) {
				tagError = `Eticheta „${tag}” nu este validă.`;
				continue;
			}
			if (data.tags.system.includes(tag)) {
				tagError = `„${tag}” este o etichetă de sistem.`;
				continue;
			}
			if (!userTags.includes(tag)) userTags = [...userTags, tag];
		}
		tagInput = '';
	}

	function removeTag(tag: string) {
		userTags = userTags.filter((value) => value !== tag);
	}

	function onTagKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' || event.key === ',') {
			event.preventDefault();
			addTag();
		}
	}

	$effect(() => {
		if (!trashOpen) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				trashOpen = false;
				trashConfirmed = false;
			}
		};
		document.addEventListener('keydown', onKey);
		cancelTrashButton?.focus();
		return () => document.removeEventListener('keydown', onKey);
	});

	async function copy(value: string) {
		await navigator.clipboard.writeText(value);
		copied = value;
		setTimeout(() => {
			if (copied === value) copied = null;
		}, 2000);
	}

	function epochToDate(value: number | null): Date | null {
		if (value == null) return null;
		return new Date(value > 1e12 ? value : value * 1000);
	}

	const dateFormatter = new Intl.DateTimeFormat('ro-RO', {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	function formatDate(value: number | Date | null): string {
		if (value == null) return '—';
		const date = value instanceof Date ? value : epochToDate(value);
		return date ? dateFormatter.format(date) : '—';
	}

	function formatBytes(bytes: number | null | undefined): string {
		if (bytes == null) return '—';
		if (bytes < 1024) return `${bytes} B`;
		const units = ['KB', 'MB', 'GB'];
		let value = bytes / 1024;
		let unit = 0;
		while (value >= 1024 && unit < units.length - 1) {
			value /= 1024;
			unit += 1;
		}
		return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
	}

	const KIND_LABELS: Record<string, string> = {
		post: 'Articol',
		page: 'Pagină',
		event: 'Eveniment',
		team: 'Echipă',
		person: 'Persoană',
		member: 'Organizație'
	};

	function stateLabel(state: string | null | undefined): string {
		switch (state) {
			case 'active':
				return 'activ';
			case 'deleted':
				return 'în coș';
			case 'purged':
				return 'eliminat definitiv';
			case 'missing':
				return 'lipsește';
			default:
				return 'necunoscut';
		}
	}

	const asset = $derived(data.atlas.asset);
	const hasAtlas = $derived(data.item.atlasId != null);
	const assetState = $derived(
		hasAtlas ? (asset?.state ?? (data.atlas.error ? null : 'missing')) : null
	);
	const isImage = $derived(data.item.type === 'image');
	const canPreview = $derived(isImage && (hasAtlas ? asset?.state === 'active' : true));
</script>

<svelte:head>
	<title>{data.item.filename} — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
	<header class="flex flex-wrap items-start justify-between gap-3">
		<div class="min-w-0">
			<div class="flex flex-wrap items-center gap-2">
				<h1 class="truncate text-2xl font-bold text-oxford" title={data.item.filename}>
					{data.item.filename}
				</h1>
				{#if !hasAtlas}
					<span class="rounded-full bg-bg-alt px-2 py-0.5 text-xs font-medium text-text-muted">fără Atlas ID</span>
				{:else if assetState === 'deleted'}
					<span class="rounded-full bg-cerry/10 px-2 py-0.5 text-xs font-medium text-cerry">în coș</span>
				{:else if assetState === 'missing' || assetState === 'purged'}
					<span class="rounded-full bg-orange/10 px-2 py-0.5 text-xs font-medium text-orange">
						{stateLabel(assetState)}
					</span>
				{/if}
				{#if asset?.pinned}
					<span
						class="rounded-full bg-sunglow/40 px-2 py-0.5 text-xs font-medium text-text"
						title="Fișierele fixate nu sunt eliminate automat din coș"
					>
						★ fixat
					</span>
				{/if}
			</div>
			<p class="mt-1 text-sm text-text-muted">
				Detalii, utilizare și acțiuni pentru un fișier din bibliotecă.
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<a
				href="/admin/media/trash"
				class="inline-flex items-center gap-1.5 rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm font-medium text-text no-underline transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
			>
				<Trash2 class="h-4 w-4" aria-hidden="true" />
				Coș media
			</a>
			<a
				href="/admin/media"
				class="inline-flex items-center gap-1.5 rounded-lg bg-oxford px-3 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
			>
				<ArrowLeft class="h-4 w-4" aria-hidden="true" />
				Biblioteca media
			</a>
		</div>
	</header>

	{#if form?.success}
		<p class="rounded-lg border border-green-600/30 bg-green-50 p-3 text-sm text-green-800" role="status">
			{form.success}
		</p>
	{/if}
	{#if form?.message}
		<p class="rounded-lg border border-cerry/30 bg-cerry/5 p-3 text-sm text-cerry" role="alert">
			{form.message}
		</p>
	{/if}
	{#if data.atlas.error}
		<p class="rounded-lg border border-orange/30 bg-orange/5 p-3 text-sm text-text" role="alert">
			{data.atlas.error} Starea și metadatele Atlas nu sunt disponibile.
		</p>
	{/if}

	<div class="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
		<section class="space-y-3" aria-labelledby="asset-preview">
			<h2 id="asset-preview" class="text-lg font-semibold text-text">Previzualizare</h2>
			<div class="overflow-hidden rounded-xl border border-bg-alt bg-white">
				{#if canPreview}
					<MediaThumbnail
						src={data.item.url}
						alt={data.item.alt}
						width={data.item.width}
						height={data.item.height}
						sizes="(max-width: 768px) 100vw, 600px"
						class="h-72 w-full"
						fit="contain"
						loading="eager"
					/>
				{:else}
					<div class="flex h-56 w-full items-center justify-center bg-bg-alt text-5xl" aria-hidden="true">
						{assetState === 'missing' || assetState === 'purged' ? '🗑' : isImage ? '🖼' : '📄'}
					</div>
				{/if}
				<div class="flex flex-wrap gap-2 border-t border-bg-alt p-3">
					<a
						href={data.item.url}
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex items-center gap-1.5 rounded border border-bg-alt px-2 py-1 text-xs font-medium text-text no-underline hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
					>
						<ExternalLink class="h-3.5 w-3.5" aria-hidden="true" />
						Deschide fișierul
					</a>
					{#if data.atlas.originalUrl}
						<a
							href={data.atlas.originalUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-1.5 rounded border border-bg-alt px-2 py-1 text-xs font-medium text-text no-underline hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
						>
							<ExternalLink class="h-3.5 w-3.5" aria-hidden="true" />
							Deschide originalul
						</a>
					{/if}
					<button
						type="button"
						class="inline-flex items-center gap-1.5 rounded bg-bg-alt px-2 py-1 text-xs font-medium text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
						onclick={() => copy(data.item.url)}
					>
						<Copy class="h-3.5 w-3.5" aria-hidden="true" />
						{copied === data.item.url ? 'Copiat' : 'Copiază URL'}
					</button>
				</div>
			</div>
		</section>

		<section class="space-y-3" aria-labelledby="asset-actions">
			<h2 id="asset-actions" class="text-lg font-semibold text-text">Acțiuni rapide</h2>
			<div class="rounded-xl border border-bg-alt bg-white p-4">
				<div class="flex flex-wrap gap-2">
					{#if asset && assetState !== 'missing' && assetState !== 'purged'}
						<form method="POST" action="?/pin">
							<input type="hidden" name="pinned" value={asset.pinned ? 'false' : 'true'} />
							<button
								type="submit"
								class="inline-flex items-center gap-2 rounded-lg border border-bg-alt px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
							>
								{#if asset.pinned}
									<PinOff class="h-4 w-4" aria-hidden="true" />
									Anulează fixarea
								{:else}
									<Pin class="h-4 w-4" aria-hidden="true" />
									Fixează (nu elimina)
								{/if}
							</button>
						</form>
					{/if}

					{#if isImage && asset && asset.state === 'active'}
						<form method="POST" action="?/renditions">
							<button
								type="submit"
								class="inline-flex items-center gap-2 rounded-lg border border-bg-alt px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
							>
								<RefreshCw class="h-4 w-4" aria-hidden="true" />
								Adaugă renditions lipsă
							</button>
						</form>
					{/if}

					{#if assetState === 'deleted'}
						<form method="POST" action="?/restore">
							<button
								type="submit"
								class="inline-flex items-center gap-2 rounded-lg bg-blue px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-blue/90 focus-visible:ring-2 focus-visible:ring-blue"
							>
								<RotateCcw class="h-4 w-4" aria-hidden="true" />
								Restaurează din coș
							</button>
						</form>
					{/if}

					{#if !data.atlas.error && (!hasAtlas || assetState === 'missing' || assetState === 'purged')}
						<form
							method="POST"
							action="?/forget"
							onsubmit={(event) => {
								if (
									!confirm(
										`Elimini „${data.item.filename}” din registrul local?\n\n${hasAtlas ? 'Assetul nu există în Atlas; linkurile rămân rupte.' : 'Rândul legacy va fi eliminat; linkurile existente pot rămâne rupte.'}`
									)
								) {
									event.preventDefault();
								}
							}}
						>
							<button
								type="submit"
								class="inline-flex items-center gap-2 rounded-lg border border-cerry/40 px-3 py-2 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
							>
								<FileX2 class="h-4 w-4" aria-hidden="true" />
								Elimină din registru
							</button>
						</form>
					{/if}

					{#if hasAtlas && !data.atlas.error && assetState !== 'deleted' && assetState !== 'missing' && assetState !== 'purged'}
						<button
							type="button"
							class="inline-flex items-center gap-2 rounded-lg border border-cerry/40 px-3 py-2 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
							onclick={openTrash}
						>
							<Trash2 class="h-4 w-4" aria-hidden="true" />
							Mută în coș
						</button>
					{/if}
				</div>
			</div>
		</section>
	</div>

	<section class="rounded-xl border border-bg-alt bg-white p-5" aria-labelledby="asset-metadata">
		<h2 id="asset-metadata" class="text-lg font-semibold text-text">Metadate</h2>
		<div class="mt-4 grid gap-6 sm:grid-cols-2">
			<div>
				<h3 class="text-sm font-semibold text-text">Registrul CMS</h3>
				<dl class="mt-2 space-y-1.5 text-sm">
					<div class="flex gap-2">
						<dt class="w-32 shrink-0 text-text-muted">ID</dt>
						<dd>{data.item.id}</dd>
					</div>
					<div class="flex gap-2">
						<dt class="w-32 shrink-0 text-text-muted">Atlas ID</dt>
						<dd class="break-all font-mono text-xs">
							{data.item.atlasId ?? '— (fără asset Atlas)'}
						</dd>
					</div>
					<div class="flex gap-2">
						<dt class="w-32 shrink-0 text-text-muted">Tip</dt>
						<dd>{data.item.type}</dd>
					</div>
					<div class="flex gap-2">
						<dt class="w-32 shrink-0 text-text-muted">MIME</dt>
						<dd class="break-all">{data.item.mimeType || '—'}</dd>
					</div>
					<div class="flex gap-2">
						<dt class="w-32 shrink-0 text-text-muted">Dimensiuni</dt>
						<dd>
							{data.item.width != null && data.item.height != null
								? `${data.item.width} × ${data.item.height}`
								: '—'}
						</dd>
					</div>
					<div class="flex gap-2">
						<dt class="w-32 shrink-0 text-text-muted">Încărcat de</dt>
						<dd>{data.item.uploadedBy || '—'}</dd>
					</div>
					<div class="flex gap-2">
						<dt class="w-32 shrink-0 text-text-muted">Încărcat la</dt>
						<dd>{formatDate(data.item.uploadedAt)}</dd>
					</div>
					<div class="flex gap-2">
						<dt class="w-32 shrink-0 text-text-muted">WP ID</dt>
						<dd>{data.item.wpId ?? '—'}</dd>
					</div>
				</dl>
			</div>

			<div>
				<h3 class="text-sm font-semibold text-text">Atlas</h3>
				{#if asset}
					<dl class="mt-2 space-y-1.5 text-sm">
						<div class="flex gap-2">
							<dt class="w-32 shrink-0 text-text-muted">Stare</dt>
							<dd>{stateLabel(asset.state)}</dd>
						</div>
						<div class="flex gap-2">
							<dt class="w-32 shrink-0 text-text-muted">Generație</dt>
							<dd>{asset.generation}</dd>
						</div>
						<div class="flex gap-2">
							<dt class="w-32 shrink-0 text-text-muted">Creat la</dt>
							<dd>{formatDate(asset.created_at)}</dd>
						</div>
						{#if asset.deleted_at != null}
							<div class="flex gap-2">
								<dt class="w-32 shrink-0 text-text-muted">Șters la</dt>
								<dd>{formatDate(asset.deleted_at)}</dd>
							</div>
						{/if}
						<div class="flex gap-2">
							<dt class="w-32 shrink-0 text-text-muted">Original</dt>
							<dd class="break-all">
								{asset.original.filename ?? 'fără nume'} · {asset.original.content_type} ·
								{formatBytes(asset.original.bytes)}
							</dd>
						</div>
						<div class="flex gap-2">
							<dt class="w-32 shrink-0 text-text-muted">SHA-256</dt>
							<dd class="break-all font-mono text-xs" title={asset.original.sha256}>
								{asset.original.sha256.slice(0, 16)}…
							</dd>
						</div>
					</dl>
				{:else}
					<p class="mt-2 text-sm text-text-muted">
						{data.atlas.error
							? 'Metadatele Atlas nu au putut fi citite.'
							: hasAtlas
								? 'Atlas nu cunoaște acest asset.'
								: 'Rând legacy: fișierul nu are un asset Atlas.'}
					</p>
				{/if}
			</div>
		</div>

		{#if isImage && asset && asset.renditions.length > 0}
			<div class="mt-5 border-t border-bg-alt pt-4">
				<h3 class="text-sm font-semibold text-text">Renditions</h3>
				<div class="mt-2 overflow-x-auto">
					<table class="w-full min-w-[36rem] text-left text-sm">
						<thead>
							<tr class="border-b border-bg-alt text-xs text-text-muted">
								<th class="py-1.5 pr-3 font-medium">Profil</th>
								<th class="py-1.5 pr-3 font-medium">Dimensiune reală</th>
								<th class="py-1.5 pr-3 font-medium">Formate</th>
								<th class="py-1.5 font-medium">Bytes</th>
							</tr>
						</thead>
						<tbody>
							{#each asset.renditions as rendition (`${rendition.max_width}`)}
								<tr class="border-b border-bg-alt/60 align-top">
									<td class="py-1.5 pr-3">w{rendition.max_width}</td>
									<td class="py-1.5 pr-3">{rendition.width} × {rendition.height}</td>
									<td class="py-1.5 pr-3">{rendition.formats.join(', ')}</td>
									<td class="py-1.5">
										{#if rendition.bytes}
											{Object.entries(rendition.bytes)
												.map(([format, bytes]) => `${format} ${formatBytes(bytes)}`)
												.join(' · ')}
										{:else}
											—
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		{/if}
	</section>

	<section class="rounded-xl border border-bg-alt bg-white p-5" aria-labelledby="asset-editorial">
		<h2 id="asset-editorial" class="text-lg font-semibold text-text">Metadate editoriale</h2>
		<form method="POST" action="?/save" class="mt-3 space-y-3">
			<div>
				<label for="asset-alt" class="mb-1 block text-sm font-medium text-text">
					Text alternativ
				</label>
				<input
					id="asset-alt"
					name="alt"
					type="text"
					value={data.item.alt}
					maxlength="500"
					class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
				<p class="mt-1 text-xs text-text-muted">
					Citit de cititoarele de ecran. Descrie conținutul imaginii, nu numele fișierului.
				</p>
			</div>
			<div>
				<label for="asset-caption" class="mb-1 block text-sm font-medium text-text">
					Descriere / legendă
				</label>
				<textarea
					id="asset-caption"
					name="caption"
					rows="3"
					maxlength="1000"
					class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				>{data.item.caption}</textarea>
			</div>
			<button
				type="submit"
				class="inline-flex items-center gap-2 rounded-lg bg-oxford px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
			>
				<Save class="h-4 w-4" aria-hidden="true" />
				Salvează metadatele
			</button>
		</form>
	</section>

	<section class="rounded-xl border border-bg-alt bg-white p-5" aria-labelledby="asset-tags">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h2 id="asset-tags" class="text-lg font-semibold text-text">Etichete</h2>
			<p class="text-xs text-text-muted">Cele de sistem se adaugă automat la upload.</p>
		</div>

		{#if data.tags.system.length > 0}
			<ul class="mt-3 flex flex-wrap gap-1.5" role="list" aria-label="Etichete de sistem">
				{#each data.tags.system as tag (tag)}
					<li
						class="rounded-full bg-bg-alt px-2.5 py-1 text-xs font-medium text-text-muted"
						title="Etichetă de sistem"
					>
						{tag}
					</li>
				{/each}
			</ul>
		{/if}

		<form method="POST" action="?/saveTags" class="mt-4 space-y-3">
			<input type="hidden" name="tags" value={userTags.join(',')} />
			<div class="flex flex-wrap gap-1.5">
				{#each userTags as tag (tag)}
					<span
						class="inline-flex items-center gap-1 rounded-full bg-blue/10 px-2.5 py-1 text-xs font-medium text-oxford"
					>
						{tag}
						<button
							type="button"
							class="rounded-full p-0.5 transition-colors hover:bg-cerry/10 hover:text-cerry focus-visible:ring-2 focus-visible:ring-blue"
							aria-label={`Elimină eticheta ${tag}`}
							onclick={() => removeTag(tag)}
						>
							<X class="h-3 w-3" aria-hidden="true" />
						</button>
					</span>
				{:else}
					<p class="text-sm text-text-muted">Nicio etichetă de utilizator.</p>
				{/each}
			</div>

			<div class="flex flex-wrap gap-2">
				<label for="asset-tag-input" class="sr-only">Adaugă o etichetă</label>
				<input
					id="asset-tag-input"
					list="asset-tag-suggestions"
					bind:value={tagInput}
					onkeydown={onTagKeydown}
					placeholder="Adaugă o etichetă…"
					class="min-w-0 flex-1 rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford sm:max-w-xs"
				/>
				<button
					type="button"
					class="rounded-lg border border-bg-alt px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
					onclick={addTag}
				>
					Adaugă
				</button>
			</div>
			<datalist id="asset-tag-suggestions">
				{#each data.userTagSuggestions as tag (tag)}
					<option value={tag}></option>
				{/each}
			</datalist>

			{#if tagError}
				<p class="text-sm text-cerry" role="alert">{tagError}</p>
			{/if}

			<button
				type="submit"
				class="inline-flex items-center gap-2 rounded-lg bg-oxford px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
			>
				<Save class="h-4 w-4" aria-hidden="true" />
				Salvează etichetele
			</button>
		</form>
	</section>

	<section class="space-y-3" aria-labelledby="asset-usage">
		<h2 id="asset-usage" class="text-lg font-semibold text-text">
			Utilizare
			{#if data.usages.length > 0}
				<span class="ml-1 text-sm font-normal text-text-muted">
					({data.usages.length} {data.usages.length === 1 ? 'referință' : 'referințe'})
				</span>
			{/if}
		</h2>
		{#if data.usages.length === 0}
			<p class="rounded-xl border border-bg-alt bg-white p-5 text-sm text-text-muted">
				Fișierul nu apare în niciun articol, pagină, eveniment, profil de echipă sau organizație
				membră.
			</p>
		{:else}
			<ul class="space-y-2" role="list">
				{#each data.usages as ref (`${ref.kind}:${ref.id}`)}
					<li class="rounded-xl border border-bg-alt bg-white p-3 text-sm">
						<a
							href={ref.href}
							class="font-medium text-oxford underline hover:text-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
						>
							{ref.title}
						</a>
						<p class="mt-0.5 text-xs text-text-muted">
							{KIND_LABELS[ref.kind] ?? ref.kind}
							{#if ref.fields.length}
								— folosită în {ref.fields.join(', ')}
							{/if}
						</p>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>

{#if trashOpen}
	<div
		use:portal
		class="fixed inset-0 z-50 flex items-center justify-center bg-oxford-dark/50 p-4"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget) closeTrash();
		}}
	>
		<div
			class="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
			role="dialog"
			aria-modal="true"
			aria-labelledby="trash-dialog-title"
			aria-describedby="trash-dialog-desc"
			tabindex="-1"
		>
			<h2 id="trash-dialog-title" class="text-lg font-bold text-cerry">
				Muți fișierul în coș?
			</h2>
			<p id="trash-dialog-desc" class="mt-1 break-all text-sm font-medium text-text">
				{data.item.filename}
			</p>

			{#if data.usages.length > 0}
				<p class="mt-3 text-sm text-text">
					Fișierul este folosit în <strong>{data.usages.length}</strong>
					{data.usages.length === 1 ? 'loc' : 'locuri'}. Paginile de mai jos rămân fără
					sursă până la restaurare:
				</p>
				<ul
					class="mt-3 max-h-48 space-y-2 overflow-y-auto rounded-lg border border-bg-alt p-3"
					role="list"
				>
					{#each data.usages as ref (`${ref.kind}:${ref.id}`)}
						<li class="text-sm">
							<a
								href={ref.href}
								class="font-medium text-oxford underline hover:text-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
							>
								{ref.title}
							</a>
							<p class="text-xs text-text-muted">
								{KIND_LABELS[ref.kind] ?? ref.kind}
								{#if ref.fields.length}
									— folosită în {ref.fields.join(', ')}
								{/if}
							</p>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-3 text-sm text-text-muted">
					Fișierul nu este folosit în niciun conținut.
				</p>
			{/if}

			<p class="mt-3 text-sm text-text-muted">
				Assetul rămâne în Atlas și poate fi restaurat din Coșul media{#if data.trashRetentionDays !=
				null} în următoarele {data.trashRetentionDays}
					{data.trashRetentionDays === 1 ? 'zi' : 'zile'}{/if}, cu același URL.
			</p>

			<form method="POST" action="?/trash" class="mt-4 space-y-4">
				<input type="hidden" name="force" value="on" />
				<label class="flex items-start gap-2 text-sm text-text">
					<input type="checkbox" bind:checked={trashConfirmed} class="mt-0.5" />
					<span>
						Confirm că vreau să mut fișierul în coș{data.usages.length > 0
							? ' deși este folosit în conținut'
							: ''}.
					</span>
				</label>

				<div class="flex flex-wrap gap-2">
					<button
						type="submit"
						class="inline-flex items-center gap-2 rounded-lg border border-cerry/40 px-4 py-2 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue disabled:cursor-not-allowed disabled:opacity-50"
						disabled={!trashConfirmed}
					>
						<Trash2 class="h-4 w-4" aria-hidden="true" />
						Mută în coș
					</button>
					<button
						type="button"
						bind:this={cancelTrashButton}
						class="rounded-lg bg-oxford px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
						onclick={closeTrash}
					>
						Anulează
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
