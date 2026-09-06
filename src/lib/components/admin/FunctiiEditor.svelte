<script lang="ts">
	interface Functie {
		functie: string;
		categorie: 'birou' | 'extinsa';
	}

	interface Props {
		functii?: Functie[];
		label?: string;
	}

	let { functii = $bindable([]), label = 'Funcții' }: Props = $props();

	const CATEGORII = [
		{ value: 'birou', label: 'Birou' },
		{ value: 'extinsa', label: 'Echipă extinsă' }
	] as const;

	function add() {
		functii = [...functii, { functie: '', categorie: 'birou' }];
	}

	function setCategorie(i: number, value: 'birou' | 'extinsa') {
		functii = functii.map((f, idx) => (idx === i ? { ...f, categorie: value } : f));
	}

	function setFunctie(i: number, value: string) {
		functii = functii.map((f, idx) => (idx === i ? { ...f, functie: value } : f));
	}

	function removeAt(i: number) {
		functii = functii.filter((_, idx) => idx !== i);
	}

	function move(i: number, dir: -1 | 1) {
		const j = i + dir;
		if (j < 0 || j >= functii.length) return;
		const copy = [...functii];
		[copy[i], copy[j]] = [copy[j], copy[i]];
		functii = copy;
	}

	const rowBtn =
		'flex h-7 w-7 items-center justify-center rounded border border-bg-alt text-xs text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40';
	const fieldClass =
		'w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford';
</script>

<div class="space-y-2">
	<span class="mb-1.5 block text-sm font-medium text-text">
		{label}
		<span class="font-normal text-text-muted">— se pot atribui mai multe funcții aceleiași persoane</span>
	</span>

	{#if functii.length > 0}
		<ul class="space-y-2" role="list">
			{#each functii as functie, i (i)}
				<li class="flex items-start gap-1.5">
					<div class="flex flex-col">
						<button
							type="button"
							class={rowBtn}
							title="Mută mai sus"
							aria-label={'Mută funcția „' + (functie.functie || 'fără nume') + '” mai sus'}
							disabled={i === 0}
							onclick={() => move(i, -1)}
						>
							▲
						</button>
						<button
							type="button"
							class={rowBtn}
							title="Mută mai jos"
							aria-label={'Mută funcția „' + (functie.functie || 'fără nume') + '” mai jos'}
							disabled={i === functii.length - 1}
							onclick={() => move(i, 1)}
						>
							▼
						</button>
					</div>
					<div class="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row">
						<select
							value={functie.categorie}
							aria-label="Categorie a funcției"
							class="{fieldClass} sm:w-44"
							onchange={(e) =>
								setCategorie(i, (e.currentTarget as HTMLSelectElement).value as 'birou' | 'extinsa')}
						>
							{#each CATEGORII as cat}
								<option value={cat.value}>{cat.label}</option>
							{/each}
						</select>
						<input
							type="text"
							value={functie.functie}
							aria-label="Funcția"
							placeholder="e.g. Vicepreședinte"
							class={fieldClass}
							oninput={(e) => setFunctie(i, (e.currentTarget as HTMLInputElement).value)}
						/>
					</div>
					<button
						type="button"
						class="rounded-lg border border-cerry/40 px-2.5 py-2 text-sm font-medium text-cerry hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
						title="Șterge funcția"
						aria-label={'Șterge funcția „' + (functie.functie || 'fără nume') + '”'}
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
		+ Adaugă funcție
	</button>
</div>