<script lang="ts">
	import { ImageOff } from '@lucide/svelte';
	import AtlasImage from '$lib/components/AtlasImage.svelte';

	interface Props {
		src: string;
		alt?: string;
		width?: number | null;
		height?: number | null;
		sizes?: string;
		class?: string;
		fit?: 'cover' | 'contain';
		zoom?: boolean;
		loading?: 'lazy' | 'eager';
	}

	let {
		src,
		alt = '',
		width,
		height,
		sizes,
		class: className = '',
		fit = 'cover',
		zoom = false,
		loading = 'lazy'
	}: Props = $props();

	let loadedSrc = $state<string | null>(null);
	let failedSrc = $state<string | null>(null);

	const status = $derived(
		loadedSrc === src ? 'loaded' : failedSrc === src ? 'error' : 'loading'
	);
</script>

<div
	class="relative overflow-hidden bg-bg-alt {className}"
	aria-busy={status === 'loading'}
>
	{#if status !== 'loaded'}
		<div
			class="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-text-muted"
			role={status === 'error' ? 'alert' : 'status'}
		>
			{#if status === 'error'}
				<ImageOff class="h-6 w-6" aria-hidden="true" />
				<span class="px-2 text-center text-xs">Imaginea nu poate fi încărcată</span>
			{:else}
				<span
					class="h-6 w-6 animate-spin rounded-full border-2 border-bg-alt border-t-oxford"
					aria-hidden="true"
				></span>
				<span class="sr-only">Se încarcă imaginea…</span>
			{/if}
		</div>
	{/if}

	<AtlasImage
		{src}
		{alt}
		{width}
		{height}
		{sizes}
		{loading}
		class="h-full w-full object-cover transition-[opacity,transform] duration-300 {fit === 'contain'
			? 'object-contain'
			: 'object-cover'} {status === 'loaded' ? 'opacity-100' : 'opacity-0'} {zoom
			? 'motion-safe:group-hover:scale-[1.03]'
			: ''}"
		onload={() => (loadedSrc = src)}
		onerror={() => (failedSrc = src)}
	/>
</div>
