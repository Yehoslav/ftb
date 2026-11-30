<script lang="ts">
	import type { PageProps } from './$types';
	import type { PostView } from '$lib/types/content';
	import { stripHtml } from '$lib/utils/html';
	import logoLong from '$lib/assets/FTB_logo_long_default-2_1.png';

	const POSTS_PER_PAGE = 12;

	let { data }: PageProps = $props();

	const dateOptions: Intl.DateTimeFormatOptions = {
		month: 'long', day: 'numeric', year: 'numeric'
	};

	// svelte-ignore state_referenced_locally — intentional one-time init from server data
	let allPosts = $state<PostView[]>($state.snapshot(data.posts));
	// svelte-ignore state_referenced_locally — intentional one-time init from server data
	let pageInfo = $state($state.snapshot(data.pageInfo));
	// svelte-ignore state_referenced_locally — intentional one-time init from server data
	let total = $state(data.total);
	let loading = $state(false);

	const featured = $derived(allPosts[0]);
	const rest = $derived(allPosts.slice(1));
	const sidebarPosts = $derived(rest.slice(0, 4));
	const gridPosts = $derived(allPosts);
	const remaining = $derived(Math.max(total - allPosts.length, 0));
	const nextBatch = $derived(Math.min(POSTS_PER_PAGE, remaining));
	const loadLabel = $derived(
		nextBatch === 1 ? 'Încarcă 1 articol' : `Încarcă ${nextBatch} articole`
	);
	const loadedLabel = $derived(
		`${allPosts.length} din ${total} ${
			total === 1 ? 'articol încărcat' : 'articole încărcate'
		}`
	);

	function toWebp(srcSet: string | null | undefined): string | undefined {
		return srcSet?.replace(/\.(jpe?g|png)(\s|,)/gi, '.webp$2');
	}

	function formatDate(iso: string): string {
		return new Date(iso).toLocaleString('ro', dateOptions);
	}

	async function loadMore() {
		if (!pageInfo?.hasNextPage || loading) return;
		loading = true;
		try {
			const res = await fetch(`/api/posts?after=${pageInfo.endCursor}`);
			const json = await res.json();
			allPosts = [...allPosts, ...json.posts];
			pageInfo = json.pageInfo;
			total = json.total;
		} finally {
			loading = false;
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

<div class="mx-auto w-full max-w-screen-xl px-6 py-16">
	<header class="mx-auto mb-10 max-w-3xl text-center md:mb-14">
		<span class="inline-flex items-center gap-2 rounded-full border border-oxford/10 bg-white/70 px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-oxford">
			Noutăți FTB
		</span>
		<h1 class="mt-5 text-4xl font-bold tracking-tight text-text md:text-5xl">
			Povești din <span class="italic text-oxford">comunitatea</span> noastră
		</h1>
		<p class="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-text-muted md:text-lg">
			Ce se întâmplă prin federație: oameni care se implică, evenimente care
			prind contur și mici victorii de organizație. Fără jargon — doar ce
			facem și de ce contează.
		</p>
	</header>

	<p class="sr-only" aria-live="polite">{loading ? 'Se încarcă articolele…' : ''}</p>

	{#if featured}
		{@const fUrl = `/noutati/${featured.slug}`}
		<div
			data-testid="news-featured"
			class="anim-item overflow-hidden rounded-3xl bg-oxford-dark text-white shadow-sm ring-1 ring-black/5"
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
							<a href={fUrl} class="no-underline transition-colors hover:text-sunglow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
								{featured.title}
							</a>
						</h2>

						<a
							href={fUrl}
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
							{@const url = `/noutati/${post.slug}`}
							<a
								data-testid="news-sidebar-item"
								href={url}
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
	{/if}

	<div id="noutati-list" class="mt-8 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
		{#each gridPosts as post, i (post.slug)}
			{@const url = `/noutati/${post.slug}`}
			{@const excerpt = post.excerpt ? stripHtml(post.excerpt) : ''}
			<article
				class="anim-item card-hover group flex flex-col overflow-hidden rounded-xl border border-bg-alt bg-white"
				style={`animation-delay: ${Math.min(i * 0.05, 0.35)}s`}
			>
				<a href={url} class="block aspect-[16/10] overflow-hidden bg-bg-alt" tabindex="-1" aria-hidden="true">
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

				<div class="flex flex-1 flex-col p-5">
					<time datetime={post.date} class="text-xs uppercase tracking-widest text-text-muted">
						{formatDate(post.date)}
					</time>
					<h3 class="mt-2 text-lg font-bold leading-snug tracking-tight text-text">
						<a href={url} class="no-underline transition-colors hover:text-blue">
							{post.title}
						</a>
					</h3>
					{#if excerpt}
						<p class="mt-2.5 flex-1 text-sm leading-relaxed text-text-muted line-clamp-3">
							{excerpt}
						</p>
					{/if}
					<a
						href={url}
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
		{/each}
	</div>

	<nav class="mt-12 flex flex-col items-center gap-3" aria-label="Paginare articole">
		{#if total > 0}
			<p class="text-sm text-text-muted" aria-live="polite">{loadedLabel}</p>
		{/if}
		{#if pageInfo?.hasNextPage}
			<button
				onclick={loadMore}
				disabled={loading}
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
