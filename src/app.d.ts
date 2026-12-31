// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	interface Window {
		/** The database thread, when the page started it ahead of its scripts (earlyDatabase.ts). */
		jambuDatabase?: Worker | null;
	}
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
