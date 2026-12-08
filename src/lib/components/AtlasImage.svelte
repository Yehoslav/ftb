<script lang="ts">
	import type { HTMLImgAttributes } from 'svelte/elements';
	import { createAtlasImageSources } from '$lib/utils/atlasImage';

	interface Props extends Omit<HTMLImgAttributes, 'src' | 'srcset' | 'width' | 'height' | 'loading' | 'fetchpriority'> {
		src: string;
		alt: string;
		width?: number | null;
		height?: number | null;
		sizes?: string;
		loading?: 'lazy' | 'eager';
		fetchpriority?: 'high' | 'auto' | 'low';
		fit?: 'contain' | 'cover' | 'fill' | 'none' | 'scale-down';
		srcset?: never;
	}

	let {
		src,
		alt,
		width,
		height,
		sizes,
		loading = 'lazy',
		fetchpriority = 'auto',
		fit,
		class: className,
		...attributes
	}: Props = $props();

	const fallbackWidth = $derived.by(() => {
		const match = sizes?.trim().match(/(?:^|[\s,])(\d+(?:\.\d+)?)px$/i);
		const parsedWidth = match ? Number(match[1]) : NaN;
		return Number.isFinite(parsedWidth) && parsedWidth > 0 ? parsedWidth : 640;
	});
	const sources = $derived(createAtlasImageSources(src, width, fallbackWidth));
</script>

<img
	{...attributes}
	src={sources.src}
	srcset={sources.srcset}
	{sizes}
	{alt}
	{width}
	{height}
	{loading}
	{fetchpriority}
	decoding="async"
	class={className}
	style:object-fit={fit}
/>
