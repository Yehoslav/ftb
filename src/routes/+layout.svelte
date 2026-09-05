<script lang="ts">
import './layout.css';
import type { LayoutProps } from './$types';
import { page, navigating } from '$app/state';
import { setContext } from 'svelte';
import Header from '$lib/components/Header.svelte';
import Footer from '$lib/components/Footer.svelte';
import Seo from '$lib/components/Seo.svelte';
import DevMenu from '$lib/components/DevMenu.svelte';
import AdminBar from '$lib/components/admin/AdminBar.svelte';
import { isDemo } from '$lib/demo';

let { children }: LayoutProps = $props();
let headerHeight = $state(0);
const isAdmin = $derived(page.url.pathname.startsWith('/admin'));

setContext('header', {
	get height() { return headerHeight; }
});
</script>

<svelte:head>
	{#if !isAdmin}
		<Seo
			title={page.data.seo?.title ?? 'FTB România'}
			description={page.data.seo?.description}
			image={page.data.seo?.image}
		/>
	{/if}
	{#if isDemo}
		<meta name="robots" content="noindex, nofollow" />
	{/if}
	<link rel="stylesheet" href="/fa/css/fa-bare.min.css">
</svelte:head>

{#if navigating.to}
	<div class="fixed top-0 left-0 right-0 z-100 h-0.5 bg-cerry animate-pulse"></div>
{/if}

<a
	href="#main-content"
	class="fixed -top-full left-4 z-60 px-4 py-2 bg-white text-oxford rounded-lg shadow-lg border border-bg-alt text-sm font-medium no-underline focus:top-4 focus:outline-2 focus:outline-oxford transition-all duration-150"
>
	Sari la conținut
</a>

{#if !isAdmin}
	<Header bind:headerHeight />

	<main id="main-content" class="min-h-screen" style={`padding-top: ${headerHeight}px`}>
		{@render children()}
	</main>

	<Footer />

	<!-- Floating tools, bottom-left (kept clear of Tridactyl's bottom-right
	     mode indicator). One container so AdminBar and DevMenu never overlap. -->
	<div class="fixed bottom-4 left-4 z-50 flex items-end gap-2 print:hidden">
		<AdminBar
			user={page.data.user}
			editUrl={page.data.editUrl}
			previewMode={page.data.isPreview}
		/>
		<DevMenu />
	</div>
{:else}
	<main id="main-content" class="min-h-screen">
		{@render children()}
	</main>
{/if}
