<script lang="ts">
	import MediaLibrary from '$lib/components/admin/MediaLibrary.svelte';

	let uploadOpen = $state(false);
</script>

<svelte:head>
	<title>Bibliotecă media — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
	<header class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-2xl font-bold text-oxford">Bibliotecă media</h1>
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				class="rounded-lg bg-oxford px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
				onclick={() => (uploadOpen = true)}
			>
				Adaugă fișier
			</button>
			<a
				href="/admin/media/trash"
				class="rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm font-semibold text-oxford no-underline transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
			>
				Coș media
			</a>
			<a
				href="/admin/media/scan"
				class="rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm font-semibold text-oxford no-underline transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
			>
				Scanează utilizarea
			</a>
		</div>
	</header>

	<MediaLibrary bind:uploadOpen showUploadButton={false} />
</div>
