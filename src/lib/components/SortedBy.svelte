<script lang="ts" generics="Order extends string">
	// Chooses what a list of words is sorted by.
	let {
		orders,
		order,
		onchoose
	}: {
		orders: (readonly [order: Order, name: string])[];
		order: Order;
		onchoose: (order: Order) => void;
	} = $props();
</script>

<p class="sorted-by" role="group" aria-label="Sort the words">
	<span class="muted">Sorted by</span>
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
