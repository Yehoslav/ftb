<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { navigating } from '$app/state';
	import {
		ArrowLeft,
		ChevronLeft,
		ChevronRight,
		Copy,
		ExternalLink,
		FileX2,
		Pin,
		PinOff,
		RefreshCw,
		Search,
		Trash2
	} from '@lucide/svelte';
	import ActionMenu from '$lib/components/admin/ActionMenu.svelte';
	import MediaThumbnail from '$lib/components/admin/MediaThumbnail.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type Status = 'stale' | 'used' | 'all';

	let filter = $state<Status>('stale');
	let query = $state('');
	let page = $state(1);
	let selected = $state<number[]>([]);
	let deletingId = $state<number | null>(null);
	let pinningId = $state<number | null>(null);
	let bulkBusy = $state(false);
	let bulkNotice = $state<string | null>(null);
	let error = $state('');

	const PAGE_SIZE = 24;
	const STALE_TOOLTIP =
		'Nu apare în niciun articol, pagină, eveniment, profil de echipă sau organizație membră.';

	const KIND_LABELS: Record<string, string> = {
		post: 'Articol',
		page: 'Pagină',
		event: 'Eveniment',
		team: 'Echipă',
		person: 'Persoană',
		member: 'Organizație'
	};

	const filtered = $derived(
		data.items.filter((item) => {
			if (filter === 'stale' && !item.stale) return false;
			if (filter === 'used' && item.stale) return false;
			const q = query.trim().toLowerCase();
			if (!q) return true;
			return (
				item.filename.toLowerCase().includes(q) ||
				(item.atlasId ?? '').toLowerCase().includes(q)
			);
		})
	);

	const pageCount = $derived(Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
	const currentPage = $derived(Math.min(page, pageCount));
	const visible = $derived(
		filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
	);

	const selectedItems = $derived(data.items.filter((item) => selected.includes(item.id)));

	function setFilter(value: Status) {
		filter = value;
		page = 1;
	}

	function toggleSelected(id: number) {
		selected = selected.includes(id)
			? selected.filter((value) => value !== id)
			: [...selected, id];
	}

	function clearSelection() {
		selected = [];
	}

	function retentionLabel(): string {
		if (data.trashRetentionDays == null) return '';
		const days = data.trashRetentionDays;
		return ` Fișierul poate fi restaurat în următoarele ${days} ${
			days === 1 ? 'zi' : 'zile'
		} din Coșul media.`;
	}

	async function copyUrl(url: string) {
		await navigator.clipboard.writeText(url);
	}

	async function pin(item: (typeof data.items)[number]) {
		if (item.atlasId == null) return;
		pinningId = item.id;
		error = '';
		try {
			const resp = await fetch(`/api/admin/media/${item.id}/pin`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ pinned: !item.pinned })
			});
			if (!resp.ok) {
				const payload = (await resp.json().catch(() => ({}))) as { error?: string };
				error = payload.error ?? `Operațiunea a eșuat (${resp.status}).`;
				return;
			}
			await invalidateAll();
		} finally {
			pinningId = null;
		}
	}

	async function remove(item: (typeof data.items)[number]) {
		const registryOnly = item.state === 'missing' || item.state === 'purged';
		const message = registryOnly
			? `Elimini „${item.filename}” din registrul local?\n\nAssetul nu există în Atlas; linkurile rămân rupte.`
			: `Muți „${item.filename}” în coșul Atlas?\n\n${retentionLabel()}`;
		if (!confirm(message)) return;

		deletingId = item.id;
		error = '';
		try {
			const url = registryOnly
				? `/api/admin/media/${item.id}?registry=true`
				: `/api/admin/media/${item.id}`;
			const resp = await fetch(url, { method: 'DELETE' });
			if (!resp.ok) {
				const payload = (await resp.json().catch(() => ({}))) as { error?: string };
				error = payload.error ?? `Ștergerea a eșuat (${resp.status}).`;
				return;
			}
			await invalidateAll();
		} finally {
			deletingId = null;
		}
	}

	async function bulkPin() {
		const targets = data.items.filter((item) => selected.includes(item.id));
		if (targets.length === 0 || bulkBusy) return;

		bulkBusy = true;
		bulkNotice = null;
		error = '';
		let pinned = 0;
		let failed = 0;
		try {
			for (const item of targets) {
				if (item.atlasId == null) {
					failed += 1;
					continue;
				}
				const resp = await fetch(`/api/admin/media/${item.id}/pin`, {
					method: 'PUT',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ pinned: true })
				});
				if (resp.ok) pinned += 1;
				else failed += 1;
			}
		} finally {
			clearSelection();
			await invalidateAll();
			bulkBusy = false;
		}
		bulkNotice = `${pinned} ${pinned === 1 ? 'fișier fixat' : 'fișiere fixate'}.${
			failed > 0 ? ` ${failed} nu au putut fi fixate.` : ''
		}`;
	}

	async function bulkTrash() {
		const targets = data.items.filter((item) => selected.includes(item.id));
		if (targets.length === 0 || bulkBusy) return;
		if (
			!confirm(
				`Muți ${targets.length} ${
					targets.length === 1 ? 'fișier' : 'fișiere'
				} în coșul Atlas?\n\nFișierele folosite în conținut sunt sărite.`
			)
		) {
			return;
		}

		bulkBusy = true;
		bulkNotice = null;
		error = '';
		let deleted = 0;
		const skipped: string[] = [];
		try {
			for (const item of targets) {
				const registryOnly = item.state === 'missing' || item.state === 'purged';
				const query = registryOnly ? '?registry=true' : '';
				const resp = await fetch(`/api/admin/media/${item.id}${query}`, {
					method: 'DELETE'
				});
				if (resp.ok) {
					deleted += 1;
					continue;
				}
				const payload = (await resp.json().catch(() => ({}))) as {
					error?: string;
					usage?: { length: number }[];
				};
				skipped.push(
					payload.usage?.length
						? `${item.filename} (folosit în ${payload.usage.length} ${
								payload.usage.length === 1 ? 'loc' : 'locuri'
							})`
						: `${item.filename} (${payload.error ?? resp.status})`
				);
			}
		} finally {
			clearSelection();
			await invalidateAll();
			bulkBusy = false;
		}
		bulkNotice = `${deleted} ${
			deleted === 1 ? 'fișier mutat în coș' : 'fișiere mutate în coș'
		}.${skipped.length > 0 ? ` Sărite: ${skipped.join('; ')}.` : ''}`;
	}
</script>

<svelte:head>
	<title>Scanare utilizare media — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6 {selectedItems.length > 0 ? 'pb-28' : ''}">
	<header class="flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-oxford">Scanare utilizare media</h1>
			<p class="mt-1 text-sm text-text-muted">
				Arată unde este folosit fiecare fișier din registrul media și marchează fișierele
				care nu apar în niciun conținut din baza de date.
			</p>
		</div>
		<div class="flex gap-2">
			<a
				href="/admin/media"
				class="inline-flex items-center gap-1.5 rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm font-medium text-text no-underline transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
			>
				<ArrowLeft class="h-4 w-4" aria-hidden="true" />
				Biblioteca media
			</a>
			<a
				href="/admin/media/scan"
				class="inline-flex items-center gap-1.5 rounded-lg bg-oxford px-3 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
			>
				<RefreshCw class="h-4 w-4" aria-hidden="true" />
				Rescanează
			</a>
			<form method="POST" action="?/resync">
				<button
					type="submit"
					class="inline-flex items-center gap-1.5 rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
					title="Reconstruiește harta de utilizare din conținutul actual"
				>
					<RefreshCw class="h-4 w-4" aria-hidden="true" />
					Resincronizează
				</button>
			</form>
		</div>
	</header>

	{#if form?.success}
		<p class="rounded-lg border border-blue/30 bg-blue/5 p-3 text-sm text-text" role="status">
			{form.success}
		</p>
	{/if}
	{#if form?.message}
		<p class="rounded-lg border border-cerry/30 bg-cerry/5 p-3 text-sm text-cerry" role="alert">
			{form.message}
		</p>
	{/if}

	{#if navigating.to}
		<p class="flex items-center gap-2 text-sm text-text-muted" role="status">
			<span
				class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-bg-alt border-t-oxford"
				aria-hidden="true"
			></span>
			Se actualizează scanarea…
		</p>
	{/if}

	<section aria-label="Sumar scanare">
		<ul class="grid grid-cols-2 gap-3 sm:grid-cols-4" role="list">
			<li class="rounded-xl border border-bg-alt bg-white p-4">
				<p class="text-xs font-medium text-text-muted">Fișiere</p>
				<p class="text-2xl font-bold text-oxford">{data.summary.total}</p>
			</li>
			<li class="rounded-xl border border-bg-alt bg-white p-4">
				<p class="text-xs font-medium text-text-muted">Folosite</p>
				<p class="text-2xl font-bold text-blue">{data.summary.used}</p>
			</li>
			<li class="rounded-xl border border-bg-alt bg-white p-4">
				<p class="text-xs font-medium text-text-muted">Neutilizate</p>
				<p class="text-2xl font-bold text-cerry">{data.summary.stale}</p>
			</li>
			<li class="rounded-xl border border-bg-alt bg-white p-4">
				<p class="text-xs font-medium text-text-muted">Referințe orfane</p>
				<p class="text-2xl font-bold text-orange">{data.summary.orphanRefs}</p>
			</li>
		</ul>
	</section>

	{#if data.summary.missing > 0 || data.summary.staleRows > 0}
		<section class="rounded-xl border border-orange/30 bg-orange/5 p-4 text-sm" aria-label="Audit utilizare">
			<p class="font-medium text-text">
				Harta de utilizare nu este sincronizată cu conținutul.
			</p>
			<p class="mt-1 text-text-muted">
				{data.summary.missing} {data.summary.missing === 1 ? 'referință lipsește' : 'referințe lipsesc'}
				din hartă, iar {data.summary.staleRows}
				{data.summary.staleRows === 1 ? 'înregistrare este învechită' : 'înregistrări sunt învechite'}.
				Folosește „Resincronizează” după ce verifici conținutul.
			</p>
		</section>
	{/if}

	<section class="space-y-3" aria-labelledby="media-scan-results">
		<div class="flex flex-wrap items-end justify-between gap-3">
			<h2 id="media-scan-results" class="text-lg font-semibold text-text">
				Rezultate
			</h2>
			<div class="flex flex-wrap gap-2" role="group" aria-label="Filtrează rezultatele">
				{#each [["stale", "Neutilizate"], ["used", "Folosite"], ["all", "Toate"]] as [value, label] (value)}
					<button
						type="button"
						class="rounded-full px-3 py-1 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue {filter ===
						value
							? 'bg-oxford text-white'
							: 'bg-bg text-text hover:bg-bg-alt'}"
						aria-pressed={filter === value}
						onclick={() => setFilter(value as Status)}
					>
						{label}
					</button>
				{/each}
			</div>
		</div>

		<div>
			<label for="media-scan-search" class="mb-1.5 block text-sm font-medium text-text">
				Caută după nume sau Atlas ID
			</label>
			<div class="relative w-full max-w-md">
				<Search
					class="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
					aria-hidden="true"
				/>
				<input
					id="media-scan-search"
					type="search"
					bind:value={query}
					oninput={() => (page = 1)}
					placeholder="ex. logo sau ih7wq4zu4kmx529qty"
					class="w-full rounded-lg border border-bg-alt py-2 pl-8 pr-3 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
			</div>
		</div>

		<p class="text-sm text-text-muted" aria-live="polite">
			{filtered.length} fișier{filtered.length === 1 ? '' : 'e'} afișat{filtered.length === 1
				? ''
				: 'e'}
			{#if pageCount > 1}
				· pagina {currentPage} din {pageCount}
			{/if}
		</p>

		{#if bulkNotice}
			<div
				class="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-blue/30 bg-blue/5 p-3 text-sm text-text"
				role="status"
			>
				<p>{bulkNotice}</p>
				<button
					type="button"
					class="text-xs font-semibold text-oxford underline focus-visible:ring-2 focus-visible:ring-blue"
					onclick={() => (bulkNotice = null)}
				>
					Închide
				</button>
			</div>
		{/if}

		{#if error}
			<p class="rounded-lg border border-cerry/30 bg-cerry/5 p-3 text-sm text-cerry" role="alert">
				{error}
			</p>
		{/if}

		{#if filtered.length === 0}
			<p class="rounded-xl border border-bg-alt bg-white p-5 text-sm text-text-muted">
				Niciun fișier nu corespunde filtrului.
			</p>
		{:else}
			<ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" role="list">
				{#each visible as item (item.id)}
					<li class="group flex flex-col rounded-lg border border-bg-alt bg-white transition duration-200 hover:border-oxford/30 hover:shadow-md focus-within:shadow-md motion-safe:hover:-translate-y-0.5">
						<div class="flex items-center justify-between gap-2 rounded-t-lg border-b border-bg-alt bg-bg/60 px-2 py-1.5">
							<input
								type="checkbox"
								class="h-4 w-4 shrink-0 accent-oxford focus-visible:ring-2 focus-visible:ring-blue"
								checked={selected.includes(item.id)}
								onchange={() => toggleSelected(item.id)}
								aria-label={`Selectează ${item.filename}`}
							/>

							<div class="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-1.5">
								{#if item.stale}
									<button
										type="button"
										class="group/pill relative inline-flex cursor-help border-0 bg-transparent p-0"
										aria-label={STALE_TOOLTIP}
									>
										<span class="rounded-full bg-cerry/10 px-2 py-0.5 text-xs font-medium text-cerry">
											neutilizat
										</span>
										<span
											class="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 hidden w-60 -translate-x-1/2 rounded-lg bg-oxford px-3 py-2 text-left text-xs font-normal text-white shadow-lg group-hover/pill:block group-focus/pill:block"
										>
											{STALE_TOOLTIP}
										</span>
									</button>
								{:else}
									<span class="rounded-full bg-blue/10 px-2 py-0.5 text-xs font-medium text-oxford">
										{item.usages.length} {item.usages.length === 1 ? 'referință' : 'referințe'}
									</span>
								{/if}
								{#if item.state === 'missing' || item.state === 'purged'}
									<span class="rounded-full bg-orange/10 px-2 py-0.5 text-xs font-medium text-orange">
										{item.state === 'missing' ? 'lipsește' : 'eliminat'}
									</span>
								{/if}
								{#if item.pinned}
									<span
										class="rounded-full bg-sunglow/40 px-1.5 py-0.5 text-[10px] font-medium text-text"
										title="Fișier fixat: nu este eliminat automat din coș"
									>
										★
									</span>
								{/if}
								{#if !item.atlasId}
									<span class="rounded-full bg-bg-alt px-2 py-0.5 text-xs font-medium text-text-muted">
										legacy
									</span>
								{/if}
								{#if item.audit.missing > 0 || item.audit.stale > 0}
									<span
										class="rounded-full bg-orange/10 px-2 py-0.5 text-xs font-medium text-orange"
										title={`${item.audit.missing} referințe lipsesc din hartă, ${item.audit.stale} înregistrări învechite`}
									>
										audit {item.audit.missing + item.audit.stale}
									</span>
								{/if}
							</div>

							<ActionMenu
								label={`Acțiuni pentru ${item.filename}`}
								class="shrink-0"
							>
								<a
									href={`/admin/media/${item.id}`}
									role="menuitem"
									class="flex items-center gap-2 rounded px-3 py-1.5 text-sm text-text no-underline hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
								>
									<ExternalLink class="h-4 w-4" aria-hidden="true" />
									Detalii
								</a>
								<button
									type="button"
									role="menuitem"
									class="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-sm text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
									onclick={() => copyUrl(item.url)}
								>
									<Copy class="h-4 w-4" aria-hidden="true" />
									Copiază URL
								</button>
								{#if item.atlasId != null && item.state !== 'missing' && item.state !== 'purged'}
									<button
										type="button"
										role="menuitem"
										class="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-sm text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
										disabled={pinningId === item.id || deletingId === item.id}
										onclick={() => pin(item)}
									>
										{#if item.pinned}
											<PinOff class="h-4 w-4" aria-hidden="true" />
											{pinningId === item.id ? 'Se procesează…' : 'Anulează fixarea'}
										{:else}
											<Pin class="h-4 w-4" aria-hidden="true" />
											{pinningId === item.id ? 'Se procesează…' : 'Fixează'}
										{/if}
									</button>
								{/if}
								{#if item.stale}
									{#if item.state === 'missing' || item.state === 'purged'}
										<button
											type="button"
											role="menuitem"
											class="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-sm text-cerry hover:bg-cerry/5 focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
											disabled={deletingId === item.id || pinningId === item.id}
											onclick={() => remove(item)}
										>
											<FileX2 class="h-4 w-4" aria-hidden="true" />
											{deletingId === item.id ? 'Se elimină…' : 'Elimină din registru'}
										</button>
									{:else}
										<button
											type="button"
											role="menuitem"
											class="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-sm text-cerry hover:bg-cerry/5 focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
											disabled={deletingId === item.id || pinningId === item.id}
											onclick={() => remove(item)}
										>
											<Trash2 class="h-4 w-4" aria-hidden="true" />
											{deletingId === item.id ? 'Se șterge…' : 'Mută în coș'}
										</button>
									{/if}
								{/if}
							</ActionMenu>
						</div>

						<div class="relative overflow-hidden">
							{#if item.type === 'image' && item.state !== 'missing' && item.state !== 'purged'}
								<a
									href={`/admin/media/${item.id}`}
									class="block focus-visible:ring-2 focus-visible:ring-blue"
									aria-label={`Deschide detaliile pentru ${item.filename}`}
								>
									<MediaThumbnail
										src={item.url}
										alt=""
										width={item.width}
										height={item.height}
										sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw"
										class="h-32 w-full"
										zoom
									/>
								</a>
							{:else}
								<div
									class="flex h-32 w-full items-center justify-center bg-bg-alt text-3xl"
									aria-hidden="true"
								>
									{item.state === 'missing' || item.state === 'purged'
										? '🗑'
										: item.type === 'video'
											? '▶'
											: '📄'}
								</div>
							{/if}
						</div>

						<div class="flex flex-1 flex-col gap-2 p-3">
							<a
								href={`/admin/media/${item.id}`}
								class="min-w-0 truncate text-sm font-medium text-oxford underline decoration-transparent underline-offset-2 hover:decoration-current focus-visible:ring-2 focus-visible:ring-blue"
								title={`Deschide detaliile pentru ${item.filename}`}
							>
								{item.filename}
							</a>

							<p class="truncate text-xs text-text-muted" title={item.atlasId ?? ''}>
								{item.type}
								{#if item.atlasId}
									· <code class="rounded bg-bg px-1">{item.atlasId}</code>
								{/if}
							</p>

							{#if item.usages.length > 0}
								<details class="text-xs">
									<summary
										class="cursor-pointer font-medium text-oxford focus-visible:ring-2 focus-visible:ring-blue"
									>
										Vezi referințele ({item.usages.length})
									</summary>
									<ul class="mt-1.5 space-y-1" role="list">
										{#each item.usages as ref (`${ref.kind}:${ref.id}`)}
											<li>
												<a
													href={ref.href}
													class="font-medium text-oxford no-underline hover:underline focus-visible:ring-2 focus-visible:ring-blue"
												>
													{ref.title}
												</a>
												<span class="text-text-muted">
													· {KIND_LABELS[ref.kind] ?? ref.kind} · {ref.fields.join(', ')}
												</span>
											</li>
										{/each}
									</ul>
								</details>
							{/if}
						</div>
					</li>
				{/each}
			</ul>

			{#if pageCount > 1}
				<nav
					class="mt-3 flex items-center justify-between gap-3 rounded-xl border border-bg-alt bg-white p-3"
					aria-label="Paginare rezultate"
				>
					<button
						type="button"
						class="inline-flex items-center gap-1.5 rounded-lg border border-bg-alt px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
						disabled={currentPage <= 1}
						onclick={() => (page = currentPage - 1)}
					>
						<ChevronLeft class="h-4 w-4" aria-hidden="true" />
						Înapoi
					</button>
					<p class="text-sm text-text-muted">Pagina {currentPage} din {pageCount}</p>
					<button
						type="button"
						class="inline-flex items-center gap-1.5 rounded-lg border border-bg-alt px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
						disabled={currentPage >= pageCount}
						onclick={() => (page = currentPage + 1)}
					>
						Înainte
						<ChevronRight class="h-4 w-4" aria-hidden="true" />
					</button>
				</nav>
			{/if}
		{/if}
	</section>

	{#if data.orphanRefs.length > 0}
		<section class="space-y-3" aria-labelledby="orphan-refs">
			<h2 id="orphan-refs" class="text-lg font-semibold text-text">
				Referințe către assets inexistente în registru
			</h2>
			<p class="text-sm text-text-muted">
				Conținutul menționează aceste Atlas IDs, dar nu există un rând în registrul media.
				Pot fi linkuri rupte sau fișiere șterse din registru.
			</p>
			<ul class="space-y-2" role="list">
				{#each data.orphanRefs as orphan (orphan.atlasId)}
					<li class="rounded-xl border border-orange/30 bg-orange/5 p-4">
						<p class="font-mono text-sm text-text">{orphan.atlasId}</p>
						<ul class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm" role="list">
							{#each orphan.usages as ref (`${ref.kind}:${ref.id}`)}
								<li>
									<a
										href={ref.href}
										class="font-medium text-oxford no-underline hover:underline focus-visible:ring-2 focus-visible:ring-blue"
									>
										{ref.title}
									</a>
									<span class="text-xs text-text-muted">
										({KIND_LABELS[ref.kind] ?? ref.kind})
									</span>
								</li>
							{/each}
						</ul>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section class="rounded-xl border border-bg-alt bg-white p-5 text-sm text-text-muted">
		<h2 class="text-base font-semibold text-text">Ce verifică scanarea</h2>
		<ul class="mt-2 list-disc space-y-1 pl-5">
			<li>Conținutul articolelor și al paginilor, inclusiv imaginile reprezentative și galeriile.</li>
			<li>Evenimente: conținut, descriere, imagine și galerie.</li>
			<li>Echipa, persoanele și organizațiile membre (fotografii și logo-uri).</li>
			<li>
				Referințele sunt potrivite după Atlas asset ID, deci orice lățime, generație sau
				format al aceleiași imagini contează.
			</li>
			<li>
				Nu pot fi detectate URL-uri scrise direct în componente Svelte sau în fișiere
				static.
			</li>
		</ul>
	</section>
</div>

{#if selectedItems.length > 0}
	<div
		class="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[min(92%,44rem)] flex-wrap items-center justify-between gap-3 rounded-xl border border-bg-alt bg-white px-4 py-3 text-text shadow-2xl"
		role="region"
		aria-label="Acțiuni pentru fișierele selectate"
	>
		<p class="text-sm font-medium" aria-live="polite">
			{bulkBusy
				? 'Se procesează…'
				: `${selectedItems.length} ${selectedItems.length === 1 ? 'selectat' : 'selectate'}`}
		</p>
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				class="rounded-lg bg-bg-alt px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				disabled={bulkBusy}
				onclick={bulkPin}
			>
				Fixează
			</button>
			<button
				type="button"
				class="rounded-lg border border-cerry/40 px-3 py-1.5 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				disabled={bulkBusy}
				onclick={bulkTrash}
			>
				Mută în coș
			</button>
			<button
				type="button"
				class="rounded-lg px-3 py-1.5 text-sm font-medium text-text-muted transition-colors hover:bg-bg hover:text-text focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				disabled={bulkBusy}
				onclick={clearSelection}
			>
				Anulează
			</button>
		</div>
	</div>
{/if}
