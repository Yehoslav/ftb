<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let filter = $state<'stale' | 'used' | 'all'>('stale');
	let query = $state('');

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
						onclick={() => (filter = value as typeof filter)}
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
				placeholder="ex. logo sau ih7wq4zu4kmx529qty"
				class="w-full max-w-md rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			/>
		</div>

		<p class="text-sm text-text-muted" aria-live="polite">
			{filtered.length} fișier{filtered.length === 1 ? '' : 'e'} afișat{filtered.length === 1
				? ''
				: 'e'}
		</p>

		{#if filtered.length === 0}
			<p class="rounded-xl border border-bg-alt bg-white p-5 text-sm text-text-muted">
				Niciun fișier nu corespunde filtrului.
			</p>
		{:else}
			<ul class="space-y-3" role="list">
				{#each filtered as item (item.id)}
					<li class="rounded-xl border border-bg-alt bg-white p-4">
						<div class="flex gap-4">
							{#if item.type === 'image'}
								<img
									src={item.url}
									alt=""
									class="h-16 w-16 shrink-0 rounded-lg border border-bg-alt object-cover"
									loading="lazy"
								/>
							{:else}
								<div
									class="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-bg-alt text-2xl"
									aria-hidden="true"
								>
									{item.type === 'video' ? '▶' : '📄'}
								</div>
							{/if}

							<div class="min-w-0 flex-1">
								<div class="flex flex-wrap items-center gap-2">
									<p class="truncate font-medium text-text" title={item.filename}>
										{item.filename}
									</p>
									{#if item.stale}
										<span class="rounded-full bg-cerry/10 px-2 py-0.5 text-xs font-medium text-cerry">
											neutilizat
										</span>
									{:else}
										<span class="rounded-full bg-blue/10 px-2 py-0.5 text-xs font-medium text-oxford">
											{item.usages.length} {item.usages.length === 1 ? 'referință' : 'referințe'}
										</span>
									{/if}
								</div>
								<p class="mt-0.5 text-xs text-text-muted">
									{item.type}
									{#if item.atlasId}
										· <code class="rounded bg-bg px-1">{item.atlasId}</code>
									{:else}
										· fără Atlas ID (legacy)
									{/if}
								</p>

								{#if item.usages.length > 0}
									<ul class="mt-2 space-y-1 border-t border-bg-alt pt-2" role="list">
										{#each item.usages as ref (`${ref.kind}:${ref.id}`)}
											<li class="flex flex-wrap items-baseline gap-x-2 text-sm">
												<a
													href={ref.href}
													class="font-medium text-oxford no-underline hover:underline focus-visible:ring-2 focus-visible:ring-blue"
												>
													{ref.title}
												</a>
												<span class="text-xs text-text-muted">
													{KIND_LABELS[ref.kind] ?? ref.kind} · {ref.fields.join(', ')}
												</span>
											</li>
										{/each}
									</ul>
								{:else}
									<p class="mt-2 border-t border-bg-alt pt-2 text-sm text-cerry">
										Nu apare în niciun articol, pagină, eveniment, profil de echipă sau
										organizație membră.
									</p>
								{/if}
							</div>
						</div>
					</li>
				{/each}
			</ul>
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
				statice.
			</li>
		</ul>
	</section>
</div>
