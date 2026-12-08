<script lang="ts">
	import { page } from '$app/state';
	import { absoluteMediaUrl } from '$lib/utils/mediaUrl';

	interface Props {
		title: string;
		description?: string;
		image?: string;
	}

	let { title, description, image }: Props = $props();

	const siteName = 'FTB România';
	const defaultDescription =
		'Federația Tinerilor Basarabeni (FTB) reunește asociațiile de studenți și tineri basarabeni din România.';

	// Social scrapers fetch `og:image` on their own, so it must be absolute;
	// media paths are stored relative to the site origin.
	const ogImage = $derived(absoluteMediaUrl(image, page.url.origin));
</script>

<title>{title} — {siteName}</title>
<meta name="description" content={description ?? defaultDescription} />
<meta property="og:title" content={title + ' — ' + siteName} />
<meta property="og:description" content={description ?? defaultDescription} />
<meta property="og:site_name" content={siteName} />
<meta property="og:type" content="website" />
{#if ogImage}
	<meta property="og:image" content={ogImage} />
{/if}
