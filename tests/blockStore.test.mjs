// What is saved on the device is only ever a shortcut: whatever goes wrong with it, the answer must be
// "not saved" (and the piece is fetched again), never an error and never a wait without end.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SavedBlocks } from '../src/lib/blockStore.ts';

/** A stand-in for IndexedDB with the few parts the store uses; `trouble` says what goes wrong next. */
function standIn(trouble = {}) {
	const saved = new Map();
	const counts = { opened: 0, transactions: 0 };
	const later = (call) => queueMicrotask(call);
	const range = ({ low, high }) => [...saved.keys()].filter((k) => k >= low && k <= high).sort((a, b) => a - b);
	const connect = () => ({
		close() {},
		transaction(_, mode) {
			counts.transactions++;
			if (trouble.lost) {
				trouble.lost--;
				throw new DOMException('The database connection is closing.', 'InvalidStateError');
			}
			const transaction = {};
			const request = (value) => {
				const made = { result: undefined };
				later(() => {
					made.result = value();
					made.onsuccess?.();
				});
				return made;
			};
			transaction.objectStore = () => ({
				get: (key) => request(() => saved.get(key)),
				getAllKeys: (keys) => request(() => (keys ? range(keys) : [...saved.keys()])),
				getAll: (keys) => request(() => range(keys).map((key) => saved.get(key))),
				put: (value, key) => request(() => trouble.full || saved.set(key, value)),
				clear: () => request(() => saved.clear())
			});
			const silent = trouble.silent && trouble.silent--;
			if (!silent)
				setImmediate(() => {
					if (trouble.full && mode === 'readwrite') {
						transaction.error = new DOMException('no room', 'QuotaExceededError');
						transaction.onabort();
					} else transaction.oncomplete();
				});
			return transaction;
		}
	});
	globalThis.IDBKeyRange = { bound: (low, high) => ({ low, high }) };
	globalThis.indexedDB = {
		open() {
			counts.opened++;
			const request = { result: connect() };
			if (!trouble.deaf) later(() => request.onsuccess());
			return request;
		}
	};
	return { counts, trouble };
}
const bytes = (...values) => Uint8Array.from(values);
const settle = () => new Promise((resolve) => setImmediate(() => setImmediate(resolve)));
/** Let `ms` milliseconds go by, in steps, so that whatever a timer sets off can set the next one. */
async function pass(t, ms) {
	for (let gone = 0; gone < ms; gone += 500) {
		t.mock.timers.tick(500);
		await settle();
	}
}

test('saved blocks come back, alone and in runs', async () => {
	standIn();
	const store = new SavedBlocks('a');
	store.put([[1, bytes(1)], [2, bytes(2)], [3, bytes(3)], [4, bytes(4)], [9, bytes(9)]]);
	store.putBoot(bytes(0));
	await settle();
	assert.deepEqual([...(await store.get([9, 4, 3, 2, 1, 7]))], [1, 2, 3, 4, 9].map((n) => [n, bytes(n)]));
	assert.deepEqual(await store.boot(), bytes(0));
	assert.deepEqual(await store.list(), [1, 2, 3, 4, 9]);
	await store.clear();
	assert.equal((await store.get([1])).size, 0);
});

test('a lost connection is opened again', async () => {
	const { counts, trouble } = standIn();
	const store = new SavedBlocks('a');
	store.put([[1, bytes(1)]]);
	await settle();
	trouble.lost = 1;
	assert.deepEqual((await store.get([1])).get(1), bytes(1));
	assert.equal(counts.opened, 2);
});

test('storage that never answers is given up, and left alone after a few times', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	for (const [trouble, wait] of [[{ silent: 99 }, 10_500], [{ deaf: true }, 4500]]) {
		const { counts } = standIn(trouble);
		const store = new SavedBlocks('a');
		let found = null;
		void store.get([1]).then((blocks) => (found = blocks));
		await pass(t, wait);
		assert.equal(found?.size, 0);
		void store.get([1]);
		await pass(t, wait);
		const { opened } = counts;
		assert.equal((await store.get([1])).size, 0); // at once this time
		assert.equal(counts.opened, opened);
	}
});

test('when the device is full nothing more is saved, but what is there can be read', async () => {
	const { counts, trouble } = standIn();
	const store = new SavedBlocks('a');
	store.put([[1, bytes(1)]]);
	await settle();
	trouble.full = true;
	store.put([[2, bytes(2)]]);
	await settle();
	const before = counts.transactions;
	store.put([[3, bytes(3)]]);
	await settle();
	assert.equal(counts.transactions, before);
	assert.deepEqual([...(await store.get([1, 2, 3])).keys()], [1]);
});
