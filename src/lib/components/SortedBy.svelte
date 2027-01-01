<script lang="ts" generics="Order extends string">
	// Chooses what a list is sorted by, or something else about it.
	let {
		label = 'Sorted by',
		orders,
		order,
		onchoose
	}: {
		label?: string;
		orders: (readonly [order: Order, name: string])[];
		order: Order;
		onchoose: (order: Order) => void;
	} = $props();
</script>

<p class="sorted-by" role="group" aria-label={label}>
	<span class="muted">{label}</span>
	{#each orders as [key, name] (key)}<button aria-pressed={order === key} onclick={() => onchoose(key)}>{name}</button>{/each}
</p>

<style>
	p {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.7rem;
		margin: 0 0 0 auto;
	}
	button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		cursor: pointer;
	}
	button:hover,
	[aria-pressed='true'] {
		color: var(--accent);
	}
	@media (max-width: 760px) {
		p {
			margin-left: 0;
		}
	}
</style>
