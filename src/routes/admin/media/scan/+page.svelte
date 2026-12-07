<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Status = 'stale' | 'used' | 'all';

	let filter = $state<Status>('stale');
	let query = $state('');
	let page = $state(1);
	let deletingId = $state<number | null>(null);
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

	function setFilter(value: Status) {
		filter = value;
		page = 1;
	}

	function retentionLabel(): string {
		if (data.trashRetentionDays == null) return '';
		const days = data.trashRetentionDays;
		return ` Fișierul poate fi restaurat în următoarele ${days} ${
			days === 1 ? 'zi' : 'zile'
		} din Coșul media.`;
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
				const payload = (await resp.json().catch(() => ({}))) as {
					error?: string;
				};
				error = payload.error ?? `Ștergerea a eșuat (${resp.status}).`;
				return;
			}
			await invalidateAll();
		} finally {
			deletingId = null;
		}
	}
</script>

<svelte:head>
	<title>Scanare utilizare media — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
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
				class="rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm font-medium text-text no-underline transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
			>
				← Biblioteca media
			</a>
			<a
				href="/admin/media/scan"
				class="rounded-lg bg-oxford px-3 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
			>
				Rescanează
			</a>
		</div>
	</header>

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
			<input
				id="media-scan-search"
				type="search"
				bind:value={query}
				oninput={() => (page = 1)}
				placeholder="ex. logo sau ih7wq4zu4kmx529qty"
				class="w-full max-w-md rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			/>
		</div>

		<p class="text-sm text-text-muted" aria-live="polite">
			{filtered.length} fișier{filtered.length === 1 ? '' : 'e'} afișat{filtered.length === 1
				? ''
				: 'e'}
			{#if pageCount > 1}
				· pagina {currentPage} din {pageCount}
			{/if}
		</p>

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
					<li class="flex flex-col rounded-lg border border-bg-alt bg-white">
						{#if item.type === 'image' && item.state !== 'missing' && item.state !== 'purged'}
							<a
								href={`/admin/media/${item.id}`}
								class="block overflow-hidden rounded-t-lg focus-visible:ring-2 focus-visible:ring-blue"
							>
								<img src={item.url} alt="" class="h-32 w-full object-cover" loading="lazy" />
							</a>
						{:else}
							<div
								class="flex h-32 w-full items-center justify-center rounded-t-lg bg-bg-alt text-3xl"
								aria-hidden="true"
							>
								{item.state === 'missing' || item.state === 'purged'
									? '🗑'
									: item.type === 'video'
										? '▶'
										: '📄'}
							</div>
						{/if}

						<div class="flex flex-1 flex-col gap-2 p-3">
							<div class="flex items-start gap-1.5">
								<a
									href={`/admin/media/${item.id}`}
									class="min-w-0 flex-1 truncate text-sm font-medium text-oxford underline decoration-transparent underline-offset-2 hover:decoration-current focus-visible:ring-2 focus-visible:ring-blue"
									title={`Deschide detaliile pentru ${item.filename}`}
								>
									{item.filename}
								</a>
								{#if item.pinned}
									<span
										class="shrink-0 rounded bg-sunglow/40 px-1.5 py-0.5 text-[10px] font-medium text-text"
										title="Fișier fixat: nu este eliminat automat din coș"
									>
										★
									</span>
								{/if}
							</div>

							<div class="flex flex-wrap items-center gap-1.5">
								{#if item.stale}
									<button
										type="button"
										class="group relative inline-flex cursor-help border-0 bg-transparent p-0"
										aria-label={STALE_TOOLTIP}
									>
										<span class="rounded-full bg-cerry/10 px-2 py-0.5 text-xs font-medium text-cerry">
											neutilizat
										</span>
										<span
											class="pointer-events-none absolute left-0 top-full z-20 mt-1 hidden w-60 rounded-lg bg-oxford px-3 py-2 text-left text-xs font-normal text-white shadow-lg group-hover:block group-focus:block"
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
								{#if !item.atlasId}
									<span class="rounded-full bg-bg-alt px-2 py-0.5 text-xs font-medium text-text-muted">
										legacy
									</span>
								{/if}
							</div>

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

							<div class="mt-auto flex flex-wrap gap-1.5 pt-1">
								<a
									href={`/admin/media/${item.id}`}
									class="rounded border border-bg-alt px-2 py-1 text-xs font-medium text-text no-underline hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
								>
									Detalii
								</a>
								{#if item.stale}
									<button
										type="button"
										class="rounded border border-cerry/40 px-2 py-1 text-xs font-medium text-cerry hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
										disabled={deletingId === item.id}
										onclick={() => remove(item)}
									>
										{deletingId === item.id
											? 'Se șterge…'
											: item.state === 'missing' || item.state === 'purged'
												? 'Elimină din registru'
												: 'Mută în coș'}
									</button>
								{/if}
							</div>
						</div>
					</li>
				{/each}
			</ul>

			{#if pageCount > 1}
				<nav
					class="flex items-center justify-between gap-3 rounded-xl border border-bg-alt bg-white p-3"
					aria-label="Paginare rezultate"
				>
					<button
						type="button"
						class="rounded-lg border border-bg-alt px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
						disabled={currentPage <= 1}
						onclick={() => (page = currentPage - 1)}
					>
						← Înapoi
					</button>
					<p class="text-sm text-text-muted">Pagina {currentPage} din {pageCount}</p>
					<button
						type="button"
						class="rounded-lg border border-bg-alt px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
						disabled={currentPage >= pageCount}
						onclick={() => (page = currentPage + 1)}
					>
						Înainte →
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
