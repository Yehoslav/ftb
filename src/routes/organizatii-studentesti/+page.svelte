<script lang="ts">
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import type { Membru } from '$lib/data/membre';
	import Placeholder from '$lib/components/Placeholder.svelte';

	type Statut = Membru['categorii'][number];

	let { data }: PageProps = $props();

	const STATUS_LABELS: Record<Statut, string> = {
		fondator: 'Fondator',
		activ: 'Activ',
		candidat: 'Candidat',
		potential: 'Potențial'
	};

	const statusuri: Array<{ cheie: Statut; eticheta: string }> = [
		{ cheie: 'fondator', eticheta: 'Fondator' },
		{ cheie: 'activ', eticheta: 'Activ' },
		{ cheie: 'candidat', eticheta: 'Candidat' },
		{ cheie: 'potential', eticheta: 'Potențial' }
	];

	const orase = $derived(
		[...new Set(data.membri.map((m) => m.oras))]
			.map((oras) => ({
				oras,
				nr: data.membri.filter((m) => m.oras === oras).length
			}))
			.sort((a, b) => b.nr - a.nr || a.oras.localeCompare(b.oras, 'ro'))
	);

	const orasSelectat = $derived.by(() => {
		const param = page.url.searchParams.get('oras');
		return param && orase.some((o) => o.oras === param) ? param : '';
	});

	const statutSelectat = $derived.by(() => {
		const param = page.url.searchParams.get('statut') as Statut | null;
		return param && param in STATUS_LABELS ? param : '';
	});

	const sortare = $derived(
		page.url.searchParams.get('sort') === 'az' ? 'az' : ('orase' as 'orase' | 'az')
	);

	const cautare = $derived(page.url.searchParams.get('q') ?? '');

	const normalizeaza = (s: string) =>
		s
			.toLowerCase()
			.normalize('NFD')
			.replace(/\p{Diacritic}/gu, '');

	const q = $derived(normalizeaza(cautare.trim()));

	const vizibile = $derived(
		data.membri.filter(
			(m) =>
				(!orasSelectat || m.oras === orasSelectat) &&
				(!statutSelectat || m.categorii.includes(statutSelectat)) &&
				(!q ||
					normalizeaza(m.abreviere).includes(q) ||
					normalizeaza(m.nume).includes(q) ||
					normalizeaza(m.oras).includes(q))
		)
	);

	const sortateAz = $derived(
		[...vizibile].sort((a, b) => a.abreviere.localeCompare(b.abreviere, 'ro'))
	);

	const areFiltreActive = $derived(
		!!orasSelectat || !!statutSelectat || sortare !== 'orase' || q !== ''
	);

	function aplicaFiltre(next: Record<string, string>) {
		const params = new URLSearchParams();
		if (next.oras ?? orasSelectat) params.set('oras', next.oras ?? orasSelectat);
		if (next.statut ?? statutSelectat) params.set('statut', next.statut ?? statutSelectat);
		const sortUrmatoare = 'sort' in next ? next.sort : sortare;
		if (sortUrmatoare === 'az') params.set('sort', 'az');
		if (next.q ?? q) params.set('q', next.q ?? q);
		const qs = params.toString();
		goto(qs ? `/organizatii-studentesti?${qs}` : '/organizatii-studentesti', {
			keepFocus: true,
			noScroll: true
		});
	}

	function onSubmit(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const valoare = (form.elements.namedItem('q') as HTMLInputElement).value;
		aplicaFiltre({ q: normalizeaza(valoare.trim()) });
	}

	function reseteaza(event: MouseEvent) {
		event.preventDefault();
		goto('/organizatii-studentesti', { noScroll: true });
	}
</script>

<svelte:head>
	<style>
		@keyframes fadeInUp {
			from { opacity: 0; transform: translateY(24px); }
			to { opacity: 1; transform: translateY(0); }
		}
		.anim-hero  { animation: fadeInUp 0.7s ease-out both; animation-delay: 0.1s; }
		.anim-lists { animation: fadeInUp 0.7s ease-out both; animation-delay: 0.2s; }

		.card {
			transition: transform 0.3s ease, box-shadow 0.3s ease;
		}
		.card:hover {
			transform: translateY(-2px);
			box-shadow: 0 8px 30px rgba(0, 0, 0, 0.06);
		}
	</style>
</svelte:head>

<div class="mx-auto w-full max-w-screen-xl px-6 py-16">
	<div class="anim-hero">
		<h1 class="text-3xl lg:text-4xl font-bold tracking-tight text-text mb-2">Organizații studențești</h1>
		<p class="text-text-muted mt-2 mb-4 max-w-2xl leading-relaxed">
			Găsește asociația studențească din orașul unde vrei să studiezi. Alege un oraș
			universitar și descoperă comunitățile care te pot ajuta după ce ajungi în România.
			Filtrează și după statutul de apartenență la federație.
		</p>
		<div class="w-10 h-0.5 bg-blue mt-3 mb-10 rounded-sm" aria-hidden="true"></div>
	</div>

	<!-- Compact filter toolbar -->
	<form
		method="GET"
		action="/organizatii-studentesti"
		aria-label="Filtrează organizațiile"
		onsubmit={onSubmit}
		class="anim-lists mb-10 rounded-xl border border-bg-alt bg-white p-4 flex flex-wrap items-center gap-3"
	>
		<div class="w-full sm:flex-1 sm:min-w-48">
			<label for="filtru-cautare" class="sr-only">Caută după nume sau oraș</label>
			<input
				id="filtru-cautare"
				type="search"
				name="q"
				value={cautare}
				placeholder="Caută după nume sau oraș…"
				class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			/>
		</div>

		<div class="w-full sm:w-auto">
			<label for="filtru-oras" class="sr-only">Oraș</label>
			<select
				id="filtru-oras"
				value={orasSelectat}
				onchange={(e) => aplicaFiltre({ oras: (e.currentTarget as HTMLSelectElement).value })}
				class="w-full sm:w-44 rounded-lg border border-bg-alt bg-white px-3 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			>
				<option value="">Toate orașele ({data.membri.length})</option>
				{#each orase as { oras, nr }}
					<option value={oras}>{oras} ({nr})</option>
				{/each}
			</select>
		</div>

		<div class="w-full sm:w-auto">
			<label for="filtru-statut" class="sr-only">Statut de apartenență</label>
			<select
				id="filtru-statut"
				value={statutSelectat}
				onchange={(e) => aplicaFiltre({ statut: (e.currentTarget as HTMLSelectElement).value })}
				class="w-full sm:w-40 rounded-lg border border-bg-alt bg-white px-3 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			>
				<option value="">Toate statele</option>
				{#each statusuri as { cheie, eticheta }}
					<option value={cheie}>{eticheta}</option>
				{/each}
			</select>
		</div>

		<div class="w-full sm:w-auto">
			<label for="filtru-sortare" class="sr-only">Ordonare</label>
			<select
				id="filtru-sortare"
				value={sortare}
				onchange={(e) => aplicaFiltre({ sort: (e.currentTarget as HTMLSelectElement).value })}
				class="w-full sm:w-44 rounded-lg border border-bg-alt bg-white px-3 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			>
				<option value="orase">Grupat pe orașe</option>
				<option value="az">Denumire A–Z</option>
			</select>
		</div>

		<button
			type="submit"
			class="rounded-lg bg-oxford px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
		>
			Caută
		</button>
	</form>

	{#snippet resetLink()}
		<a
			href="/organizatii-studentesti"
			onclick={reseteaza}
			class="text-sm font-medium text-blue no-underline hover:underline focus-visible:ring-2 focus-visible:ring-blue"
		>
			Resetează filtrele
		</a>
	{/snippet}

	{#snippet card(membru: Membru)}
		<article class="card bg-white rounded-xl border border-bg-alt p-6">
			<div class="flex items-start justify-between gap-4">
				<div class="min-w-0">
					<h3 class="font-bold text-text">{membru.abreviere}</h3>
					<p class="text-xs text-text-muted mt-0.5">{membru.nume}</p>
				</div>
				{#if membru.logo}
					<AtlasImage
						src={membru.logo}
						alt={membru.abreviere}
						width={membru.logoWidth}
						height={membru.logoHeight}
						sizes="48px"
						class="w-12 h-12 object-contain shrink-0"
						loading="lazy"
					/>
				{/if}
			</div>

			{#if membru.categorii.length > 0}
				<div class="mt-3 flex flex-wrap gap-1.5">
					{#each membru.categorii as categorie}
						<span class="rounded-full bg-bg-alt px-2.5 py-0.5 text-[11px] font-semibold text-text-muted">
							{STATUS_LABELS[categorie]}
						</span>
					{/each}
				</div>
			{/if}

			<Placeholder label="Beneficiu pentru studenți — de completat" tone="content">
				<p class="mt-3 text-sm text-text-muted leading-relaxed">
					Asociație studențească basarabeană în {membru.oras}.
				</p>
			</Placeholder>

			<div class="mt-4 space-y-1.5 text-sm text-text-muted">
				{#if membru.email}
					<p><i class="fa-solid fa-envelope mr-1.5 text-blue"></i>{membru.email}</p>
				{/if}
				{#if membru.presedinte}
					<p><span class="font-medium text-text">Președinte:</span> {membru.presedinte}</p>
				{/if}
			</div>

			{#if membru.socialLinks}
				<div class="mt-3 flex gap-3">
					{#each Object.entries(membru.socialLinks) as [platform, url]}
						<a
							href={url}
							target="_blank"
							rel="noopener noreferrer"
							class="text-sm text-text-muted hover:text-blue no-underline transition-colors"
						>
							{platform}
						</a>
					{/each}
				</div>
			{/if}
		</article>
	{/snippet}

	<!-- Results -->
	<section class="anim-lists space-y-10" aria-live="polite">
		{#if vizibile.length === 0}
			<div class="rounded-xl border border-bg-alt bg-white p-10 text-center">
				<p class="text-text-muted">Nicio organizație nu corespunde filtrelor alese.</p>
				<a
					href="/organizatii-studentesti"
					onclick={reseteaza}
					class="mt-4 inline-block rounded-lg bg-oxford px-4 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
				>
					Resetează filtrele
				</a>
			</div>
		{:else if sortare === 'az'}
			<header class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-xl lg:text-2xl font-bold text-text tracking-tight">
					{vizibile.length} organizație{vizibile.length === 1 ? '' : 'i'} · ordonate A–Z
				</h2>
				{#if areFiltreActive}
					{@render resetLink()}
				{/if}
			</header>
			<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
				{#each sortateAz as membru}
					{@render card(membru)}
				{/each}
			</div>
		{:else if orasSelectat}
			<header class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-xl lg:text-2xl font-bold text-text tracking-tight">
					{vizibile.length} organizație{vizibile.length === 1 ? '' : 'i'} în {orasSelectat}
				</h2>
				{#if areFiltreActive}
					{@render resetLink()}
				{/if}
			</header>
			<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
				{#each vizibile as membru}
					{@render card(membru)}
				{/each}
			</div>
		{:else}
			{#if areFiltreActive}
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="text-sm text-text-muted">
						{vizibile.length} organizație{vizibile.length === 1 ? '' : 'i'} corespund filtrelor
					</p>
					{@render resetLink()}
				</div>
			{/if}
			{#each orase as { oras, nr }}
				{@const list = vizibile.filter((m) => m.oras === oras)}
				{#if list.length > 0}
					<section>
						<h2 class="text-xl lg:text-2xl font-bold text-text tracking-tight mb-6">
							{oras} ({list.length})
						</h2>
						<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
							{#each list as membru}
								{@render card(membru)}
							{/each}
						</div>
					</section>
				{/if}
			{/each}
		{/if}

		<p class="rounded-lg border border-bg-alt bg-white p-4 text-xs text-text-muted leading-relaxed">
			Această pagină enumeră asociațiile studențești din orașele universitare, indiferent de
			statutul lor față de federație (membru fondator, activ, candidat sau potențial).
			Organizații care nu sunt membre ale federației dar pot ajuta studenții în anumite
			orașe se pot adăuga după confirmarea datelor și a criteriilor de includere.
		</p>
		<p class="rounded-lg border border-bg-alt bg-white p-4 text-xs text-text-muted leading-relaxed">
			Pentru structura internă a federației (conducere și statutul asociațiilor), vezi
			<a href="/org/structura-organizatie" class="text-blue no-underline hover:text-oxford transition-colors">
				Structura organizației
			</a>.
		</p>
	</section>
</div>
