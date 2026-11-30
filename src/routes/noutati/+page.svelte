<script lang="ts">
	import type { PageProps } from './$types';
	import type { PostView } from '$lib/types/content';
	import { stripHtml } from '$lib/utils/html';
	import logoLong from '$lib/assets/FTB_logo_long_default-2_1.png';
	import { resolve } from '$app/paths';

	const POSTS_PER_PAGE = 12;

	type GroupMode = 'category' | 'tag' | 'year';
	type FilterOption = { value: string; label: string; count: number };
	type FilterOptions = {
		categories: FilterOption[];
		tags: FilterOption[];
		periods: FilterOption[];
	};
	type PostsResponse = {
		posts: PostView[];
		total: number;
		pageInfo: { hasNextPage: boolean; endCursor: string | null };
	};

	const emptyFilterOptions: FilterOptions = { categories: [], tags: [], periods: [] };
	let { data }: PageProps = $props();
	function snapshotInitialData() {
		return $state.snapshot(data);
	}
	const initialData = snapshotInitialData();

	const dateOptions: Intl.DateTimeFormatOptions = {
		month: 'long', day: 'numeric', year: 'numeric'
	};

	let initialPosts = $state<PostView[]>([...initialData.posts]);
	let allPosts = $state<PostView[]>([...initialData.posts]);
	let pageInfo = $state(initialData.pageInfo);
	let total = $state(initialData.total);
	let gridPosts = $state<PostView[]>([...initialData.posts]);
	let gridPageInfo = $state(initialData.pageInfo);
	let gridTotal = $state(initialData.total);
	let loading = $state(false);
	let filtering = $state(false);
	let groupMode = $state<GroupMode>('category');
	let selectedCategory = $state('');
	let selectedTag = $state('');
	let selectedYear = $state('');
	let searchDraft = $state('');
	let activeSearch = $state('');
	let filterError = $state('');
	let requestId = 0;
	let filterController: AbortController | undefined;
	let loadMoreController: AbortController | undefined;

	const filterOptions = $derived(
		(data as PageProps['data'] & { filterOptions?: FilterOptions }).filterOptions ??
			emptyFilterOptions
	);

	const featured = $derived(initialPosts[0]);
	const rest = $derived(initialPosts.slice(1));
	const sidebarPosts = $derived(rest.slice(0, 4));
	const hasActiveFilters = $derived(
		Boolean(selectedCategory || selectedTag || selectedYear || activeSearch)
	);
	const remaining = $derived(Math.max(gridTotal - gridPosts.length, 0));
	const nextBatch = $derived(Math.min(POSTS_PER_PAGE, remaining));
	const loadLabel = $derived(
		nextBatch === 1 ? 'Încarcă 1 articol' : `Încarcă ${nextBatch} articole`
	);
	const loadedLabel = $derived(
		`${gridPosts.length} din ${gridTotal} ${
			gridTotal === 1 ? 'articol încărcat' : 'articole încărcate'
		}`
	);
	const yearOptions = $derived.by(() => {
		const counts: Record<string, number> = {};
		for (const period of filterOptions.periods) {
			const match = /^(\d{4})-(\d{2})$/.exec(period.value);
			if (!match) continue;
			counts[match[1]] = (counts[match[1]] ?? 0) + period.count;
		}
		return Object.entries(counts)
			.map(([value, count]) => ({ value, label: value, count }))
			.sort((a, b) => b.value.localeCompare(a.value));
	});

	function toWebp(srcSet: string | null | undefined): string | undefined {
		return srcSet?.replace(/\.(jpe?g|png)(\s|,)/gi, '.webp$2');
	}

	function formatDate(iso: string): string {
		return new Date(iso).toLocaleString('ro', dateOptions);
	}

	function activeQuery(after?: string | null): URLSearchParams {
		const params = new URLSearchParams();
		if (after) params.set('after', after);
		if (selectedCategory) params.set('category', selectedCategory);
		if (selectedTag) params.set('tag', selectedTag);
		if (selectedYear) params.set('year', selectedYear);
		if (activeSearch) params.set('search', activeSearch);
		return params;
	}

	async function applyFilters(commitSearch = false) {
		if (commitSearch) activeSearch = searchDraft.trim();
		filterError = '';
		loadMoreController?.abort();
		loadMoreController = undefined;
		loading = false;
		filterController?.abort();
		const currentRequest = ++requestId;

		if (!hasActiveFilters) {
			gridPosts = [...allPosts];
			gridTotal = total;
			gridPageInfo = { ...pageInfo };
			filtering = false;
			return;
		}

		filterController = new AbortController();
		filtering = true;
		try {
			const query = activeQuery();
			const res = await fetch(`/api/posts?${query}`, { signal: filterController.signal });
			if (!res.ok) throw new Error('Nu am putut încărca articolele filtrate.');
			const json = (await res.json()) as PostsResponse;
			if (currentRequest !== requestId) return;
			gridPosts = json.posts;
			gridPageInfo = json.pageInfo;
			gridTotal = json.total;
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') return;
			if (currentRequest === requestId) {
				gridPosts = [];
				gridTotal = 0;
				gridPageInfo = { hasNextPage: false, endCursor: null };
				filterError = 'Articolele nu au putut fi încărcate. Încearcă din nou.';
			}
		} finally {
			if (currentRequest === requestId) filtering = false;
		}
	}

	function chooseFacet(value: string) {
		if (groupMode === 'category') selectedCategory = selectedCategory === value ? '' : value;
		if (groupMode === 'tag') selectedTag = selectedTag === value ? '' : value;
		void applyFilters(true);
	}

	function chooseYear(year: string) {
		selectedYear = selectedYear === year ? '' : year;
		void applyFilters(true);
	}

	function changeGroupMode(mode: GroupMode) {
		if (groupMode === mode) return;

		groupMode = mode;
		selectedCategory = '';
		selectedTag = '';
		selectedYear = '';
		void applyFilters(true);
	}

	function resetControls() {
		loadMoreController?.abort();
		loadMoreController = undefined;
		loading = false;
		filterController?.abort();
		requestId += 1;
		selectedCategory = '';
		selectedTag = '';
		selectedYear = '';
		searchDraft = '';
		activeSearch = '';
		groupMode = 'category';
		filterError = '';
		filtering = false;
		gridPosts = [...allPosts];
		gridTotal = total;
		gridPageInfo = { ...pageInfo };
	}

	async function loadMore() {
		if (!gridPageInfo?.hasNextPage || loading || filtering) return;
		const controller = new AbortController();
		loadMoreController = controller;
		loading = true;
		const currentRequest = requestId;
		try {
			const query = activeQuery(gridPageInfo.endCursor);
			const res = await fetch(`/api/posts?${query}`, { signal: controller.signal });
			if (!res.ok) throw new Error('Nu am putut încărca alte articole.');
			const json = (await res.json()) as PostsResponse;
			if (currentRequest !== requestId) return;
			gridPosts = [...gridPosts, ...json.posts];
			gridPageInfo = json.pageInfo;
			gridTotal = json.total;
			if (!hasActiveFilters) {
				allPosts = [...allPosts, ...json.posts];
				pageInfo = json.pageInfo;
				total = json.total;
			}
		} catch {
			if (currentRequest === requestId) {
				filterError = 'Alte articole nu au putut fi încărcate. Încearcă din nou.';
			}
		} finally {
			if (currentRequest === requestId && loadMoreController === controller) {
				loading = false;
				loadMoreController = undefined;
			}
		}
	}
</script>

<svelte:head>
	<style>
		@keyframes fadeInUp {
			from { opacity: 0; transform: translateY(24px); }
			to { opacity: 1; transform: translateY(0); }
		}
		.anim-item { animation: fadeInUp 0.6s ease-out both; }

		.card-hover {
			transition: transform 0.3s ease, box-shadow 0.3s ease;
		}
		.card-hover:hover {
			transform: translateY(-3px);
			box-shadow: 0 12px 32px rgba(0, 0, 0, 0.08);
		}

		@media (prefers-reduced-motion: reduce) {
			.anim-item { animation: none; }
			.card-hover:hover { transform: none; box-shadow: none; }
		}
	</style>
</svelte:head>

<div class="w-full pb-16">
	<section
		class="relative overflow-hidden bg-blue-hero/40 px-6 pb-36 pt-14 md:pb-72 md:pt-24"
		aria-labelledby="news-hero-title"
	>
		<div
			class="pointer-events-none absolute inset-0 opacity-25"
			style:background-size="28px 28px"
			style:background-image="radial-gradient(circle, rgba(119, 126, 153,0.55) 1px, transparent 1px)"
		></div>
		<img
			src={logoLong}
			alt=""
			aria-hidden="true"
			class="pointer-events-none absolute left-1/2 top-1/2 w-72 -translate-x-1/2 -translate-y-1/2 opacity-[0.12] md:w-96"
		/>
		<div class="relative mx-auto max-w-4xl text-center">
			<span class="inline-flex items-center gap-2 rounded-full border border-text/15 bg-white/80 px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-text backdrop-blur-sm">
				Noutăți FTB
			</span>
			<h1 id="news-hero-title" class="mt-5 text-4xl font-bold tracking-tight text-text md:text-5xl">
				Povești din <span class="italic">comunitatea</span> noastră
			</h1>
			<p class="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-text/85 md:text-lg">
				Ce se întâmplă prin federație: oameni care se implică, evenimente care
				prind contur și mici victorii de organizație. Fără jargon — doar ce
				facem și de ce contează.
			</p>
		</div>
	</section>

	<div class="mx-auto w-full max-w-screen-xl px-6">
	<p class="sr-only" aria-live="polite">
		{loading ? 'Se încarcă articolele…' : filtering ? 'Se aplică filtrele…' : ''}
	</p>

	{#if featured}
		<div class="relative z-10 -mt-28 md:-mt-62">
		<div
			data-testid="news-featured"
			class="anim-item overflow-hidden rounded-3xl bg-oxford-dark text-white shadow-xl shadow-oxford/15 ring-1 ring-black/5"
			style="animation-delay: 0.05s"
		>
			<div class="grid min-w-0 lg:grid-cols-[1.15fr_1fr]">
				<article data-testid="news-featured-main" class="group relative min-w-0 overflow-hidden">
					{#if featured.featuredImage?.node?.sourceUrl}
						<picture>
							<source
								type="image/webp"
								srcset={toWebp(featured.featuredImage.node.srcSet)}
								sizes="(max-width: 1024px) 100vw, 58vw"
							/>
							<img
								class="absolute inset-0 h-full w-full object-cover opacity-75 transition duration-700 group-hover:scale-105"
								src={featured.featuredImage.node.sourceUrl}
								srcset={featured.featuredImage.node.srcSet ?? undefined}
								sizes="(max-width: 1024px) 100vw, 58vw"
								width={featured.featuredImage.node.mediaDetails?.width ?? undefined}
								height={featured.featuredImage.node.mediaDetails?.height ?? undefined}
								alt=""
								loading="eager"
								decoding="async"
							/>
						</picture>
					{:else}
						<div class="absolute inset-0 bg-gradient-to-br from-oxford via-blue to-oxford-dark"></div>
					{/if}
					<div class="absolute inset-0 bg-gradient-to-t from-oxford-dark via-oxford-dark/65 to-oxford-dark/10"></div>

					<div data-testid="news-featured-content" class="relative flex h-full min-h-[360px] flex-col justify-end p-7 sm:min-h-[420px] md:p-10">
						<div class="flex flex-wrap items-center gap-2">
							<span class="inline-flex w-fit items-center gap-2 rounded-full bg-sunglow px-3 py-1 text-xs font-bold uppercase tracking-widest text-oxford">
								<i class="fa-solid fa-newspaper" aria-hidden="true"></i>
								Recomandat
							</span>
							<time datetime={featured.date} class="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white/85 backdrop-blur-sm">
								{formatDate(featured.date)}
							</time>
						</div>

						<h2 class="mt-5 max-w-2xl text-3xl font-bold leading-tight tracking-tight lg:text-4xl">
							<a href={resolve('/noutati/[slug]', { slug: featured.slug })} class="no-underline transition-colors hover:text-sunglow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
								{featured.title}
							</a>
						</h2>

						<a
							href={resolve('/noutati/[slug]', { slug: featured.slug })}
							class="mt-7 inline-flex w-fit items-center gap-2 rounded-lg bg-sunglow px-5 py-2.5 text-sm font-semibold text-oxford no-underline transition-all duration-200 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
						>
							Citește articolul
							<i class="fa-solid fa-arrow-right text-xs" aria-hidden="true"></i>
						</a>
					</div>
				</article>

				<aside data-testid="news-sidebar" aria-label="Ultimele articole" class="flex min-w-0 flex-col border-t border-white/10 lg:border-t-0 lg:border-l">
					<div class="p-6 md:p-8">
						<span class="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-sunglow">
							<span class="relative flex h-2 w-2">
								<span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-sunglow opacity-75"></span>
								<span class="relative inline-flex h-2 w-2 rounded-full bg-sunglow"></span>
							</span>
							Actualizat recent
						</span>
						<h3 class="mt-3 text-2xl font-bold tracking-tight lg:text-3xl">
							Ultimele articole
						</h3>
						<p class="mt-2 text-sm leading-relaxed text-white/60">
							Cele mai noi povești din comunitatea FTB.
						</p>
					</div>

					<div class="min-w-0 divide-y divide-white/10">
						{#each sidebarPosts as post (post.slug)}
							<a
								data-testid="news-sidebar-item"
								href={resolve('/noutati/[slug]', { slug: post.slug })}
								class="group flex items-center gap-3 px-4 py-4 transition-colors hover:bg-white/5 no-underline sm:gap-4 sm:px-6"
							>
								<span class="relative inline-flex h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-white/10">
									{#if post.featuredImage?.node?.sourceUrl}
										<img
											src={post.featuredImage.node.sourceUrl}
											srcset={post.featuredImage.node.srcSet ?? undefined}
											sizes="56px"
											width={post.featuredImage.node.mediaDetails?.width ?? undefined}
											height={post.featuredImage.node.mediaDetails?.height ?? undefined}
											alt=""
											class="h-full w-full object-cover transition duration-500 group-hover:scale-105"
											loading="lazy"
											decoding="async"
										/>
									{:else}
										<span class="flex h-full w-full items-center justify-center bg-gradient-to-br from-oxford to-blue">
											<i class="fa-solid fa-newspaper text-lg text-white/35" aria-hidden="true"></i>
										</span>
									{/if}
								</span>
								<span class="min-w-0 flex-1">
									<span class="block line-clamp-2 font-semibold leading-snug text-white transition-colors group-hover:text-sunglow">
										{post.title}
									</span>
									<span class="mt-1 block truncate text-xs text-white/55">
										{formatDate(post.date)}
									</span>
								</span>
								<i class="fa-solid fa-arrow-right text-sm text-white/45 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:text-sunglow" aria-hidden="true"></i>
							</a>
						{/each}
						{#if sidebarPosts.length === 0}
							<p class="px-6 py-8 text-sm text-white/60">Mai multe articole în curând.</p>
						{/if}
					</div>
				</aside>
			</div>
		</div>
		</div>
	{/if}

	<section class="mt-10" aria-label="Filtrează articolele">
        <div class="flex flex-col">
		<div class="flex flex-col gap-5 lg:flex-row lg:items-start">
			<div class="min-w-0 flex-1">
				<fieldset>
					<legend class="sr-only">Grupează articolele după</legend>
					<div class="flex flex-wrap gap-1 rounded-xl bg-bg p-1">
						<button type="button" aria-pressed={groupMode === 'category'} onclick={() => changeGroupMode('category')} class={['rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue', { 'bg-white text-oxford shadow-sm': groupMode === 'category', 'text-text-muted': groupMode !== 'category' }]}>Categorii</button>
						<button type="button" aria-pressed={groupMode === 'tag'} onclick={() => changeGroupMode('tag')} class={['rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue', { 'bg-white text-oxford shadow-sm': groupMode === 'tag', 'text-text-muted': groupMode !== 'tag' }]}>Etichete</button>
						<button type="button" aria-pressed={groupMode === 'year'} onclick={() => changeGroupMode('year')} class={['rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue', { 'bg-white text-oxford shadow-sm': groupMode === 'year', 'text-text-muted': groupMode !== 'year' }]}>Ani</button>
					</div>
				</fieldset>
			</div>

			<form class="flex w-full items-center gap-2 lg:w-1/2 lg:max-w-[50%] lg:flex-none" onsubmit={(event) => { event.preventDefault(); void applyFilters(true); }}>
				<div class="min-w-0 flex-1">
					<div class="relative">
						<i class="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-text-muted" aria-hidden="true"></i>
						<input id="news-search" aria-label="Caută articole" bind:value={searchDraft} type="search" placeholder="Cuvinte-cheie…" class="w-full rounded-xl border border-bg-alt bg-white py-2.5 pl-9 pr-3 text-sm text-text placeholder:text-text-muted focus-visible:border-blue focus-visible:outline-2 focus-visible:outline-blue" />
					</div>
				</div>
				<button type="submit" disabled={filtering} class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-oxford px-4 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-wait disabled:opacity-60">Caută</button>
			</form>
		</div>
	</div>


				<div class="mt-4 flex flex-wrap items-center gap-2">
					{#if groupMode === 'tag'}
						<select
							aria-label="Filtrează după etichetă"
							bind:value={selectedTag}
							onchange={() => void applyFilters(true)}
							class="max-w-full rounded-xl border border-bg-alt bg-white px-3 py-2.5 text-sm text-text focus-visible:outline-2 focus-visible:outline-blue"
						>
							<option value="">Toate etichetele</option>
							{#each filterOptions.tags as option (option.value)}
								<option value={option.value}>{option.label} ({option.count})</option>
							{/each}
						</select>
					{:else}
						<div class="flex flex-wrap gap-2" role="group" aria-label={groupMode === 'category' ? 'Categorii' : 'Ani'}>
							<button
								type="button"
								aria-pressed={groupMode === 'category' ? selectedCategory === '' : selectedYear === ''}
								onclick={() => groupMode === 'category' ? chooseFacet('') : chooseYear('')}
								class={['rounded-full border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue', {
									'border-oxford bg-oxford text-white': groupMode === 'category' ? selectedCategory === '' : selectedYear === '',
									'border-bg-alt bg-bg text-text': groupMode === 'category' ? selectedCategory !== '' : selectedYear !== ''
								}]}
							>
								Toate
							</button>
							{#each (groupMode === 'category' ? filterOptions.categories : yearOptions) as option (option.value)}
								<button
									type="button"
									aria-pressed={groupMode === 'category' ? selectedCategory === option.value : selectedYear === option.value}
									onclick={() => groupMode === 'category' ? chooseFacet(option.value) : chooseYear(option.value)}
									class={['rounded-full border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue', {
										'border-oxford bg-oxford text-white': groupMode === 'category' ? selectedCategory === option.value : selectedYear === option.value,
										'border-bg-alt bg-bg text-text': groupMode === 'category' ? selectedCategory !== option.value : selectedYear !== option.value
									}]}
								>
									{option.label} <span class="ml-1 opacity-75">({option.count})</span>
								</button>
							{/each}
						</div>
					{/if}
					<button type="button" onclick={resetControls} class="ml-auto rounded-lg px-2 py-1 text-sm font-semibold text-blue underline decoration-transparent underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue">Resetează filtrele</button>
				</div>
				{#if filterError}
					<p class="mt-2 text-sm font-medium text-cerry" role="alert">{filterError}</p>
				{/if}
		{#if filtering}
			<p class="mt-2 text-sm text-text-muted" role="status">Se aplică filtrele…</p>
		{/if}
    </section>

	<div id="noutati-list" class="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
		{#each gridPosts as post, i (post.slug)}
				{@const excerpt = post.excerpt ? stripHtml(post.excerpt) : ''}
			<article
				class="anim-item card-hover group flex flex-col overflow-hidden rounded-xl border border-bg-alt bg-white"
				style={`animation-delay: ${Math.min(i * 0.05, 0.35)}s`}
			>
				<a href={resolve('/noutati/[slug]', { slug: post.slug })} class="block aspect-[16/10] overflow-hidden bg-bg-alt" tabindex="-1" aria-hidden="true">
					{#if post.featuredImage?.node?.sourceUrl}
						<picture>
							<source
								type="image/webp"
								srcset={toWebp(post.featuredImage.node.srcSet)}
								sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
							/>
							<img
								class="h-full w-full object-cover transition duration-500 group-hover:scale-105"
								src={post.featuredImage.node.sourceUrl}
								srcset={post.featuredImage.node.srcSet ?? undefined}
								sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
								width={post.featuredImage.node.mediaDetails?.width ?? undefined}
								height={post.featuredImage.node.mediaDetails?.height ?? undefined}
								alt=""
								loading="lazy"
								decoding="async"
							/>
						</picture>
					{:else}
						<div class="flex h-full w-full items-center justify-center bg-gradient-to-br from-oxford to-blue">
							<i class="fa-solid fa-newspaper text-4xl text-white/25" aria-hidden="true"></i>
						</div>
					{/if}
				</a>

				<div class="flex min-w-0 flex-1 flex-col p-5">
					<time datetime={post.date} class="text-xs uppercase tracking-widest text-text-muted">
						{formatDate(post.date)}
					</time>
					<h3 class="mt-2 text-lg font-bold leading-snug tracking-tight text-text">
						<a href={resolve('/noutati/[slug]', { slug: post.slug })} class="no-underline transition-colors hover:text-blue">
							{post.title}
						</a>
					</h3>
					{#if excerpt}
						<p class="mt-2.5 flex-1 text-sm leading-relaxed text-text-muted line-clamp-3">
							{excerpt}
						</p>
					{/if}
					<a
						href={resolve('/noutati/[slug]', { slug: post.slug })}
						class="mt-auto inline-flex items-center gap-1.5 pt-5 text-sm font-semibold text-oxford no-underline transition-colors hover:text-blue"
					>
						Citește mai mult
						<i
							class="fa-solid fa-arrow-right text-xs transition-transform duration-300 group-hover:translate-x-0.5"
							aria-hidden="true"
						></i>
					</a>
				</div>
			</article>
		{:else}
			<p class="col-span-full rounded-xl border border-bg-alt bg-white px-6 py-10 text-center text-text-muted">
				{filtering ? 'Se încarcă articolele…' : filterError || 'Nu am găsit articole care să corespundă filtrelor.'}
			</p>
		{/each}
	</div>

	<nav class="mt-12 flex flex-col items-center gap-3" aria-label="Paginare articole">
		{#if gridTotal > 0}
			<p class="text-sm text-text-muted" aria-live="polite">{loadedLabel}</p>
		{/if}
		{#if gridPageInfo?.hasNextPage}
			<button
				onclick={loadMore}
				disabled={loading || filtering}
				aria-controls="noutati-list"
				class="inline-flex items-center gap-2 rounded-full border border-blue px-6 py-3 text-sm font-medium tracking-wide text-blue transition-all duration-300 hover:bg-blue hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
			>
				{loading ? 'Se încarcă…' : loadLabel}
				<i class="fa-solid fa-chevron-down text-xs" aria-hidden="true"></i>
			</button>
		{/if}
	</nav>

	<section data-testid="newsletter" class="relative mt-14 overflow-hidden rounded-3xl border border-bg-alt bg-white px-6 py-10 md:px-10 md:py-12">
		<div
			class="pointer-events-none absolute inset-0 opacity-40"
			style:background-size="28px 28px"
			style:background-image="radial-gradient(circle, rgba(47,55,141,0.14) 1px, transparent 1px)"
		></div>
		<img
			src={logoLong}
			alt=""
			aria-hidden="true"
			class="pointer-events-none absolute -bottom-8 -right-8 w-64 opacity-[0.06] md:-bottom-12 md:-right-12 md:w-80"
		/>

		<div class="relative grid gap-8 lg:grid-cols-[1fr_0.9fr] lg:items-center">
			<div>
				<div class="flex flex-wrap items-center gap-3">
					<img src={logoLong} alt="FTB România" class="h-8 w-auto" />
					<span class="inline-flex items-center rounded-full border border-orange/30 bg-orange/10 px-3 py-1 text-xs font-semibold text-cerry-dark">
						Newsletter · În pregătire
					</span>
				</div>
				<h2 class="mt-5 text-3xl font-bold tracking-tight text-text md:text-4xl">
					Rămâi aproape de activitatea noastră.
				</h2>
				<p class="mt-3 max-w-xl text-sm leading-relaxed text-text-muted md:text-base">
					Un loc pentru noutăți despre ce facem, povești din comunitate și
					lucruri la care merită să fii atent. Fără program fix — doar ce avem
					de spus.
				</p>
			</div>

			<form aria-describedby="newsletter-note">
				<fieldset disabled class="opacity-90">
					<legend class="sr-only">Înscriere la newsletter</legend>
					<label for="newsletter-email" class="block text-sm font-medium text-text">
						E-mail
					</label>
					<div class="mt-2 flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
						<input
							id="newsletter-email"
							name="email"
							type="email"
							autocomplete="email"
							placeholder="tu@exemplu.com"
							class="min-w-0 flex-1 rounded-lg border border-bg-alt bg-bg px-4 py-3 text-text placeholder:text-text-muted/70 disabled:cursor-not-allowed"
						/>
						<button
							type="submit"
							class="inline-flex items-center justify-center gap-2 rounded-lg bg-oxford px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-oxford-light disabled:cursor-not-allowed disabled:opacity-60"
						>
							Anunță-mă
							<i class="fa-solid fa-arrow-right text-xs" aria-hidden="true"></i>
						</button>
					</div>
				</fieldset>
				<p id="newsletter-note" class="mt-3 text-xs leading-relaxed text-text-muted">
					Formularul este în pregătire. Până îl activăm, ne poți scrie la
					<a href="mailto:contact@ftbromania.ro" class="text-blue no-underline hover:text-oxford">
						contact@ftbromania.ro
					</a>.
				</p>
			</form>
		</div>
	</section>
	</div>
</div>
