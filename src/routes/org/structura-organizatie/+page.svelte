<script lang="ts">
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import type { PageProps } from './$types';
	import PageIntro from '$lib/components/PageIntro.svelte';
	import { areFunctieIn, functiiDin } from '$lib/data/echipa';

	let { data }: PageProps = $props();

	const birou = $derived(data.echipa.filter((m) => areFunctieIn(m, 'birou')));
	const extinsa = $derived(data.echipa.filter((m) => areFunctieIn(m, 'extinsa')));

	/*
	 * Founders first, then the stored `ordine` — the same order the admin list
	 * shows, which is the order that list edits.
	 */
	const membriOrdonati = $derived([
		...data.membri.filter((m) => m.categorii.includes('fondator')),
		...data.membri.filter((m) => !m.categorii.includes('fondator'))
	]);

	function isFondator(categorii: string[]): boolean {
		return categorii.includes('fondator');
	}

	function initials(nume: string): string {
		return nume
			.split(' ')
			.map((c) => c[0])
			.join('');
	}
</script>

<svelte:head>
	<style>
		@keyframes fadeInUp {
			from { opacity: 0; transform: translateY(24px); }
			to { opacity: 1; transform: translateY(0); }
		}
		.anim-body  { animation: fadeInUp 0.7s ease-out both; animation-delay: 0.2s; }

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
	<PageIntro
		title="Structura organizației"
		lede="Conducerea și rețeaua de asociații ale federației, după statut. Pentru descoperirea pe orașe, vezi organizațiile studențești."
		parent={{ href: '/org', label: 'Organizație' }}
	/>

	<a
		href="/organizatii-studentesti"
		class="inline-flex items-center gap-1.5 text-sm font-medium text-blue no-underline hover:text-oxford transition-colors"
	>
		Organizații studențești
		<i class="fa-solid fa-arrow-right text-xs" aria-hidden="true"></i>
	</a>

	<div class="anim-body space-y-16">
		<!-- Leadership -->
		<section>
			<h2 class="text-xl lg:text-2xl font-bold text-text tracking-tight mb-8">Birou de conducere</h2>
			<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
				{#each birou as member}
					<div class="card bg-white rounded-xl border border-bg-alt p-8 flex flex-col items-center text-center gap-4">
						{#if member.foto}
							<AtlasImage
								src={member.foto}
								alt={member.nume}
								width={member.fotoWidth}
								height={member.fotoHeight}
								sizes="80px"
								class="w-20 h-20 rounded-full object-cover shrink-0"
								loading="lazy"
							/>
						{:else}
							<div class="w-20 h-20 rounded-full bg-blue text-white flex items-center justify-center text-xl font-bold shrink-0">
								{initials(member.nume)}
							</div>
						{/if}
						<div>
							<h3 class="font-semibold text-text text-lg">{member.nume}</h3>
							<p class="text-sm text-text-muted mt-0.5">{functiiDin(member, 'birou').join(' · ')}</p>
						</div>
					</div>
				{/each}
			</div>
		</section>

		{#if extinsa.length > 0}
			<section>
				<h2 class="text-xl lg:text-2xl font-bold text-text tracking-tight mb-8">Echipa extinsă</h2>
				<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
					{#each extinsa as member}
						<div class="card bg-white rounded-xl border border-bg-alt p-8 flex flex-col items-center text-center gap-4">
							{#if member.foto}
								<AtlasImage
									src={member.foto}
									alt={member.nume}
									width={member.fotoWidth}
									height={member.fotoHeight}
									sizes="80px"
									class="w-20 h-20 rounded-full object-cover shrink-0"
									loading="lazy"
								/>
							{:else}
								<div class="w-20 h-20 rounded-full bg-blue-light text-blue flex items-center justify-center text-xl font-bold shrink-0">
									{initials(member.nume)}
								</div>
							{/if}
							<div>
								<h3 class="font-semibold text-text text-lg">{member.nume}</h3>
								<p class="text-sm text-text-muted mt-0.5">{functiiDin(member, 'extinsa').join(' · ')}</p>
							</div>
						</div>
					{/each}
				</div>
			</section>
		{/if}

		<!-- Member network (governance) -->
		<section>
			<h2 class="text-xl lg:text-2xl font-bold text-text tracking-tight mb-2">Organizații membre</h2>
			<p class="text-sm text-text-muted mb-8">
				Rețeaua federației. Organizațiile fondatoare sunt evidențiate. Pentru descoperirea pe centre universitare, vezi
				<a href="/organizatii-studentesti" class="text-blue no-underline hover:text-oxford">organizațiile studențești</a>.
			</p>

			{#if membriOrdonati.length > 0}
				<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
					{#each membriOrdonati as membru}
						{@const fondator = isFondator(membru.categorii)}
						<article
							class="card relative overflow-hidden rounded-xl border p-6 {fondator
								? 'border-sunglow/60 bg-white'
								: 'border-bg-alt bg-white'}"
						>
							{#if fondator}
								<div
									class="pointer-events-none absolute inset-0"
									style:background="linear-gradient(135deg, color-mix(in oklch, var(--color-sunglow) 18%, white), white 55%, color-mix(in oklch, var(--color-sunglow) 8%, white))"
									aria-hidden="true"
								></div>
								<div
									class="pointer-events-none absolute inset-0 opacity-40"
									style:background-size="24px 24px"
									style:background-image="radial-gradient(circle, rgba(47,55,141,0.12) 1px, transparent 1px)"
									aria-hidden="true"
								></div>
							{/if}

							<!-- Logo as a corner texture, fully visible (logos are rare on the site) -->
							{#if membru.logo}
								<AtlasImage
									src={membru.logo}
									alt=""
									width={membru.logoWidth}
									height={membru.logoHeight}
									sizes="(max-width: 768px) 240px, 280px"
									class="pointer-events-none absolute bottom-4 right-4 h-1/3 w-auto max-w-[65%] object-contain opacity-30"
									loading="lazy"
									aria-hidden="true"
								/>
							{/if}

							<div class="relative">
								{#if fondator}
									<span class="absolute right-0 top-0 inline-flex items-center rounded-full border border-sunglow/60 bg-sunglow/25 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-oxford">
										Fondator
									</span>
								{/if}
								<h3 class="font-bold leading-snug text-text {fondator ? 'pr-24' : ''}">
									{membru.abreviere} — {membru.nume}
								</h3>
								<div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
									<p class="inline-flex items-center gap-1.5 text-sm font-semibold text-text">
										<i class="fa-solid fa-location-dot text-xs text-blue" aria-hidden="true"></i>
										{membru.oras}, jud. {membru.judet}
									</p>
								</div>
								<div class="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm text-text-muted">
									{#if membru.presedinte}
										<p><span class="font-medium text-text">Președinte:</span> {membru.presedinte}</p>
									{/if}
									{#if membru.telefon}
										<p><span class="font-medium text-text">Telefon:</span> {membru.telefon}</p>
									{/if}
									{#if membru.email}
										<p><span class="font-medium text-text">Email:</span> {membru.email}</p>
									{/if}
									{#if membru.dataInfiintarii}
										<p><span class="font-medium text-text">Înființată:</span> {membru.dataInfiintarii}</p>
									{/if}
									{#if membru.adresa}
										<p class="pr-24 sm:col-span-2 md:pr-32">
											<span class="font-medium text-text">Adresă:</span> {membru.adresa}
										</p>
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
							</div>
						</article>
					{/each}
				</div>
			{/if}
		</section>
	</div>
</div>
