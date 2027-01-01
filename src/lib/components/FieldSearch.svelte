<script module lang="ts">
	export interface Field {
		key: string;
		label: string;
		/** an example, in a field that one types in */
		hint?: string;
		/** Makes it a choice; the first one, with an empty value, stands for all. Those of one group that
		 *  follow each other stand below its name. */
		choices?: { value: string; text: string; group?: string }[];
		/** on a phone it waits behind a button */
		more?: boolean;
		/** something is always chosen in it, and stays when the search is cleared */
		always?: boolean;
	}
</script>

<script lang="ts" generics="Values extends Record<string, string>">
	// The search of a page: one frame with a field for each part of an entry, set apart from the list
	// or map below it.
	let {
		label,
		fields,
		values = $bindable(),
		onsubmit
	}: {
		/** says what is searched, for those who do not see where the frame stands */
		label: string;
		fields: (Field & { key: keyof Values & string })[];
		values: Values;
		/** Enter was pressed */
		onsubmit?: () => void;
	} = $props();

	const id = $props.id();
	let all = $state(false);
	const used = $derived(fields.some(({ key, always }) => values[key] && !always));
	const set = (key: string, value: string) => (values = { ...values, [key]: value });
	const grouped = (choices: NonNullable<Field['choices']>) => {
		const groups: { name?: string; members: typeof choices }[] = [];
		for (const choice of choices) {
			if (!groups.length || groups.at(-1)!.name !== choice.group) groups.push({ name: choice.group, members: [] });
			groups.at(-1)!.members.push(choice);
		}
		return groups;
	};
	const clear = () => (values = Object.fromEntries(fields.map(({ key, always }) => [key, always ? values[key] : ''])) as Values);
</script>

<form
	class="search"
	class:all
	role="search"
	aria-label={label}
	onsubmit={(event) => {
		event.preventDefault();
		onsubmit?.();
	}}
>
	<div class="parts">
		{#each fields as { key, label, hint, choices, more, always } (key)}
			<div class="part" class:more class:used={values[key] && !always}>
				<label for="{id}-{key}">{label}</label>
				{#if choices}
					<select id="{id}-{key}" value={values[key]} onchange={(event) => set(key, event.currentTarget.value)}>
						{#each grouped(choices) as { name, members }, i (i)}
							{#if name}
								<optgroup label={name}>{#each members as { value, text } (value)}<option {value}>{text}</option>{/each}</optgroup>
							{:else}
								{#each members as { value, text } (value)}<option {value}>{text}</option>{/each}
							{/if}
						{/each}
					</select>
				{:else}
					<input
						id="{id}-{key}"
						type="search"
						placeholder={hint}
						autocomplete="off"
						autocapitalize="off"
						spellcheck="false"
						value={values[key]}
						oninput={(event) => set(key, event.currentTarget.value)}
					/>
				{/if}
			</div>
		{/each}
	</div>
	<div class="actions">
		{#if fields.some(({ more }) => more)}
			<button type="button" class="open" aria-expanded={all} onclick={() => (all = !all)}>
				{all ? 'Fewer fields' : 'More fields'}
			</button>
		{/if}
		{#if used}<button type="button" onclick={clear}>Clear</button>{/if}
	</div>
	<!-- without it, Enter does nothing in a form with several fields -->
	<button class="visually-hidden" tabindex="-1">Search</button>
</form>

<style>
	.search,
	.parts {
		display: flex;
	}
	.search {
		border: 1px solid var(--coast);
		border-radius: var(--radius);
		background: var(--paper);
	}
	.parts {
		flex: 1;
		min-width: 0;
	}
	.part {
		flex: 1 1 0;
		min-width: 0;
		padding: 5px 14px 4px;
	}
	.part + .part {
		border-left: 1px solid var(--border);
	}
	.part:focus-within {
		box-shadow: inset 0 -2px 0 var(--accent);
	}
	label {
		display: block;
		overflow: hidden;
		color: var(--muted);
		font-size: 0.88rem;
		line-height: 18px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.used label {
		color: var(--accent);
	}
	input,
	select {
		display: block;
		width: 100%;
		height: 25px;
		padding: 0;
		border: 0;
		border-radius: 0;
		outline: 0;
		background: none;
		color: var(--ink);
		appearance: none;
		font-size: 1rem;
		text-overflow: ellipsis;
	}
	/* an example is no value */
	input::placeholder {
		color: var(--coast);
	}
	select {
		padding-right: 16px;
		background:
			linear-gradient(45deg, transparent 50%, var(--muted) 50%) right 5px center / 5px 5px no-repeat,
			linear-gradient(-45deg, transparent 50%, var(--muted) 50%) right 0 center / 5px 5px no-repeat;
		cursor: pointer;
	}
	option,
	optgroup {
		background: var(--paper);
	}
	button {
		padding: 0 16px;
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	.actions {
		display: flex;
	}
	.actions button {
		border-left: 1px solid var(--border);
	}
	.actions .open {
		display: none;
	}
	@media (max-width: 760px) {
		.search {
			display: block;
		}
		.parts {
			display: grid;
			grid-template-columns: 1fr 1fr;
		}
		.part {
			padding: 5px 12px 4px;
		}
		.part:nth-child(odd) {
			border-left: 0;
		}
		.part:nth-child(n + 3) {
			border-top: 1px solid var(--border);
		}
		.part:last-child:nth-child(odd) {
			grid-column: 1 / -1;
		}
		.search:not(.all) .more:not(.used) {
			display: none;
		}
		input,
		select {
			height: 30px;
		}
		.actions {
			justify-content: space-between;
		}
		.actions:not(:empty) {
			border-top: 1px solid var(--border);
		}
		.actions button,
		.actions .open {
			display: block;
			border: 0;
			line-height: 36px;
		}
		.actions .open:only-child {
			flex: 1;
		}
	}
</style>
