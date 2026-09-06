<script lang="ts">
	interface Props {
		items: Array<{ label: string; value: string }>;
		label?: string;
		labelPlaceholder?: string;
		valuePlaceholder?: string;
		valueType?: 'text' | 'url';
		addLabel?: string;
	}

	let {
		items = $bindable([]),
		label = '',
		labelPlaceholder = 'Etichetă',
		valuePlaceholder = 'Valoare',
		valueType = 'text',
		addLabel = '+ Adaugă'
	}: Props = $props();

	function add() {
		items = [...items, { label: '', value: '' }];
	}

	function setLabel(i: number, value: string) {
		items = items.map((it, idx) => (idx === i ? { ...it, label: value } : it));
	}

	function setValue(i: number, value: string) {
		items = items.map((it, idx) => (idx === i ? { ...it, value } : it));
	}

	function removeAt(i: number) {
		items = items.filter((_, idx) => idx !== i);
	}

	function move(i: number, dir: -1 | 1) {
		const j = i + dir;
		if (j < 0 || j >= items.length) return;
		const copy = [...items];
		[copy[i], copy[j]] = [copy[j], copy[i]];
		items = copy;
	}

	const rowBtn =
		'flex h-7 w-7 items-center justify-center rounded border border-bg-alt text-xs text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40';
</script>

<div class="space-y-2">
	{#if label}
		<span class="mb-1.5 block text-sm font-medium text-text">{label}</span>
	{/if}

	{#if items.length > 0}
		<ul class="space-y-2" role="list">
			{#each items as item, i (i)}
				<li class="flex items-start gap-1.5">
					<div class="flex flex-col">
						<button
							type="button"
							class={rowBtn}
							title="Mută mai sus"
							aria-label={'Mută „' + (item.label || item.value) + '” mai sus'}
							disabled={i === 0}
							onclick={() => move(i, -1)}
						>
							▲
						</button>
						<button
							type="button"
							class={rowBtn}
							title="Mută mai jos"
							aria-label={'Mută „' + (item.label || item.value) + '” mai jos'}
							disabled={i === items.length - 1}
							onclick={() => move(i, 1)}
						>
							▼
						</button>
					</div>
					<input
						type="text"
						value={item.label}
						placeholder={labelPlaceholder}
						class="min-w-0 flex-1 rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						oninput={(e) => setLabel(i, (e.currentTarget as HTMLInputElement).value)}
					/>
					<input
						type={valueType === 'url' ? 'url' : 'text'}
						value={item.value}
						placeholder={valuePlaceholder}
						class="min-w-0 flex-1 rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						oninput={(e) => setValue(i, (e.currentTarget as HTMLInputElement).value)}
					/>
					<button
						type="button"
						class="rounded-lg border border-cerry/40 px-2.5 py-2 text-sm font-medium text-cerry hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
						title="Șterge"
						aria-label={'Șterge „' + (item.label || item.value) + '”'}
						onclick={() => removeAt(i)}
					>
						✕
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	<button
		type="button"
		onclick={add}
		class="rounded-lg border border-dashed border-bg-alt px-3 py-2 text-sm font-medium text-text-muted transition-colors hover:border-blue hover:text-blue focus-visible:ring-2 focus-visible:ring-blue"
	>
		{addLabel}
	</button>
</div>