/**
 * coupling.ts — the arithmetic behind the isoglosses: the main axes along which languages differ, and the
 * coupling of languages by the old words that live on in them.
 *
 * The data of the coupling are binary presence variables: for each etymon, which clades (or languages)
 * reflect it. Two related reads of the pairwise "Ising" coupling over these variables, each picked for
 * its job:
 *
 *   • couplingModel   — a cheap Gaussian graphical model (partial correlations from the shrunk
 *                       inverse covariance). Recomputed on every filter change to colour the map,
 *                       where we only need similar units to land near each other in colour space.
 *   • conditionalOdds — the exact pairwise-maximum-entropy conditional P(x_i = 1 | the rest), fit by
 *                       logistic pseudo-likelihood. Run once per click for the quantitative J / odds
 *                       shown in the affinity table.
 */

/** Gauss-Jordan inverse of a small square matrix (item count is at most a couple hundred). */
function invert(A: number[][]): number[][] {
	const n = A.length;
	const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
	for (let col = 0; col < n; col++) {
		let piv = col;
		for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
		[M[col], M[piv]] = [M[piv], M[col]];
		const d = M[col][col];
		if (Math.abs(d) < 1e-12) continue;
		for (let j = 0; j < 2 * n; j++) M[col][j] /= d;
		for (let r = 0; r < n; r++)
			if (r !== col) {
				const f = M[r][col];
				for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[col][j];
			}
	}
	return M.map((row) => row.slice(n));
}

/** Cyclic Jacobi eigen-decomposition of a symmetric matrix (Numerical-Recipes rotations). Returns
 *  eigenvalues and their eigenvectors as the COLUMNS of `vectors`. n is at most a couple hundred, so
 *  the O(n^3) sweeps are cheap. */
function jacobiEigen(Ain: number[][]): { values: number[]; vectors: number[][] } {
	const n = Ain.length;
	const a = Ain.map((r) => r.slice());
	const v = Array.from({ length: n }, (_, i) =>
		Array.from({ length: n }, (_, j): number => (i === j ? 1 : 0))
	);
	for (let iter = 0; iter < 100; iter++) {
		let off = 0;
		for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
		if (off < 1e-16) break;
		for (let p = 0; p < n; p++)
			for (let q = p + 1; q < n; q++) {
				const apq = a[p][q];
				if (Math.abs(apq) < 1e-18) continue;
				const theta = (a[q][q] - a[p][p]) / (2 * apq);
				const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
				const c = 1 / Math.sqrt(t * t + 1);
				const s = t * c;
				const tau = s / (1 + c);
				a[p][p] -= t * apq;
				a[q][q] += t * apq;
				a[p][q] = a[q][p] = 0;
				for (let k = 0; k < n; k++)
					if (k !== p && k !== q) {
						const akp = a[k][p];
						const akq = a[k][q];
						a[k][p] = a[p][k] = akp - s * (akq + tau * akp);
						a[k][q] = a[q][k] = akq + s * (akp - tau * akq);
					}
				for (let k = 0; k < n; k++) {
					const vkp = v[k][p];
					const vkq = v[k][q];
					v[k][p] = vkp - s * (vkq + tau * vkp);
					v[k][q] = vkq + s * (vkp - tau * vkq);
				}
			}
	}
	return { values: a.map((row, i) => row[i]), vectors: v };
}

/** So many vectors are followed at a time: the axes that are asked for, and some more, with which these
 *  are found in a few rounds. */
const FOLLOWED = 12;
const ROUNDS = 40;

/**
 * The main axes of a symmetric matrix that says how alike things are: for each thing its place on the
 * axis along which they differ most, on the second and so on. These are the eigenvectors of the highest
 * eigenvalues. The largest entry of each is positive, so that the result is always the same.
 */
export function mainAxes(matrix: number[][], dims = 3): number[][] {
	const n = matrix.length;
	const times = (a: ArrayLike<number>, b: ArrayLike<number>) => {
		let sum = 0;
		for (let i = 0; i < n; i++) sum += a[i] * b[i];
		return sum;
	};
	const through = (vector: Float64Array) => Float64Array.from(matrix, (row) => times(row, vector));
	/** makes them stand at right angles to each other, and each as long as 1 */
	const straighten = (vectors: Float64Array[]) => {
		vectors.forEach((vector, k) => {
			for (let round = 0; round < 2; round++)
				for (const before of vectors.slice(0, k)) {
					const shared = times(vector, before);
					for (let i = 0; i < n; i++) vector[i] -= shared * before[i];
				}
			const length = Math.sqrt(times(vector, vector)) || 1;
			for (let i = 0; i < n; i++) vector[i] /= length;
		});
		return vectors;
	};
	const start = Array.from({ length: Math.min(FOLLOWED, n) }, (_, k) => Float64Array.from({ length: n }, (_, i) => Math.cos(1.7 * (k + 1) * (i + 1))));
	let vectors = straighten(start);
	for (let round = 0; round < ROUNDS; round++) vectors = straighten(vectors.map(through));
	const after = vectors.map(through);
	const { values, vectors: turned } = jacobiEigen(vectors.map((vector) => after.map((other) => times(vector, other))));
	const highest = [...values.keys()].sort((a, b) => values[b] - values[a]).slice(0, dims);
	const axes = highest.map((which) => {
		const axis = Array.from({ length: n }, (_, i) => vectors.reduce((sum, vector, k) => sum + turned[k][which] * vector[i], 0));
		const largest = axis.reduce((best, value) => (Math.abs(value) > Math.abs(best) + 1e-9 ? value : best), 0);
		return largest < 0 ? axis.map((value) => -value) : axis;
	});
	return matrix.map((_, i) => axes.map((axis) => axis[i]));
}

/** Pairwise coupling matrix for a set of binary presence variables — the Gaussian graphical model
 *  used to colour the map. Covariance of the indicators over `sets` → fixed-intensity shrinkage of
 *  the off-diagonals toward zero (keeps the matrix well-conditioned for inversion) → precision →
 *  partial correlation rho_ij = -P_ij / sqrt(P_ii P_jj), with rho_ii = 1. */
export function couplingModel(sets: string[][], items: string[]): number[][] {
	const n = items.length;
	if (n === 0) return [];
	const idx = new Map(items.map((it, i) => [it, i]));
	const N = sets.length || 1;
	const co = Array.from({ length: n }, () => new Array<number>(n).fill(0));
	const cnt = new Array<number>(n).fill(0);
	for (const s of sets) {
		const ii: number[] = [];
		for (const it of s) {
			const k = idx.get(it);
			if (k !== undefined) ii.push(k);
		}
		for (let a = 0; a < ii.length; a++) {
			cnt[ii[a]]++;
			for (let b = a + 1; b < ii.length; b++) {
				co[ii[a]][ii[b]]++;
				co[ii[b]][ii[a]]++;
			}
		}
	}
	const cov = Array.from({ length: n }, () => new Array<number>(n).fill(0));
	for (let a = 0; a < n; a++)
		for (let b = 0; b < n; b++) {
			const pa = cnt[a] / N,
				pb = cnt[b] / N;
			const pab = a === b ? pa : co[a][b] / N;
			cov[a][b] = pab - pa * pb;
		}
	const shrink = 0.1;
	for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) cov[a][b] *= 1 - shrink;
	for (let a = 0; a < n; a++) if (cov[a][a] < 1e-9) cov[a][a] = 1e-9;
	const prec = invert(cov);
	const coupling = Array.from({ length: n }, () => new Array<number>(n).fill(0));
	for (let a = 0; a < n; a++)
		for (let b = 0; b < n; b++) {
			if (a === b) coupling[a][b] = 1;
			else {
				const den = Math.sqrt(prec[a][a] * prec[b][b]);
				coupling[a][b] = den ? -prec[a][b] / den : 0;
			}
		}
	return coupling;
}

/** Exact pairwise-maximum-entropy conditional: fit P(x_target = 1 | all other units) by
 *  L2-regularised logistic pseudo-likelihood and return each other unit's log-odds effect bⱼ.
 *  e^{bⱼ} is the multiplier on the target's presence odds when unit j is present vs absent, holding
 *  every other unit fixed — the tangible "odds of a shared reflex" read of the Ising coupling.
 *  Solved by Newton/IRLS on the mean logistic loss, which reaches the optimum in a handful of steps
 *  (a couple hundred units, one fit per click). Returns log-odds aligned to `items`; target's own
 *  entry is 0. */
export function conditionalOdds(sets: string[][], items: string[], target: string): number[] {
	const n = items.length;
	const idx = new Map(items.map((it, i) => [it, i]));
	const ti = idx.get(target);
	if (ti === undefined || n < 2) return new Array<number>(n).fill(0);
	// parameter layout: column 0 is the intercept, then one column per non-target unit (so m = n)
	const col = new Array<number>(n).fill(-1);
	let m = 1;
	for (let k = 0; k < n; k++) if (k !== ti) col[k] = m++;
	// each etymon → the columns of its present non-target units + whether the target is present (y)
	const rows: { cols: number[]; y: number }[] = [];
	let yc = 0;
	for (const s of sets) {
		const cols: number[] = [];
		let y = 0;
		for (const it of s) {
			const k = idx.get(it);
			if (k === undefined) continue;
			if (k === ti) y = 1;
			else cols.push(col[k]);
		}
		rows.push({ cols, y });
		yc += y;
	}
	const N = rows.length || 1;
	const lambda = 1 / N; // mild L2 on the couplings (the intercept is left unpenalised)
	const theta = new Array<number>(m).fill(0);
	theta[0] = Math.log((yc + 1) / (N - yc + 1)); // init at the target's marginal log-odds

	// mean logistic loss + ridge, evaluated at an arbitrary parameter vector (for the line search)
	const loss = (th: number[]): number => {
		let nll = 0;
		for (const { cols, y } of rows) {
			let z = th[0];
			for (const c of cols) z += th[c];
			// softplus(z) − y·z, in the numerically stable branch
			nll += (z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z))) - y * z;
		}
		let pen = 0;
		for (let c = 1; c < m; c++) pen += th[c] * th[c];
		return nll / N + 0.5 * lambda * pen;
	};

	// Newton / IRLS with a backtracking line search. The raw Newton step can overshoot into the
	// region where the sigmoid saturates (the fit becomes separable for sparse units), so we only
	// accept a step that actually decreases the loss — this keeps the fast convergence while
	// guaranteeing the couplings stay at the finite regularised optimum.
	const cand = new Array<number>(m).fill(0);
	for (let iter = 0; iter < 50; iter++) {
		const g = new Array<number>(m).fill(0);
		const H = Array.from({ length: m }, () => new Array<number>(m).fill(0));
		for (const { cols, y } of rows) {
			let z = theta[0];
			for (const c of cols) z += theta[c];
			const p = 1 / (1 + Math.exp(-z));
			const w = p * (1 - p);
			const e = p - y;
			g[0] += e;
			H[0][0] += w;
			for (const c of cols) {
				g[c] += e;
				H[0][c] += w;
				H[c][0] += w;
			}
			for (let x = 0; x < cols.length; x++) {
				const ca = cols[x];
				H[ca][ca] += w;
				for (let z2 = x + 1; z2 < cols.length; z2++) {
					const cb = cols[z2];
					H[ca][cb] += w;
					H[cb][ca] += w;
				}
			}
		}
		for (let i = 0; i < m; i++) {
			g[i] /= N;
			for (let j = 0; j < m; j++) H[i][j] /= N;
		}
		for (let c = 1; c < m; c++) {
			g[c] += lambda * theta[c]; // ridge keeps H positive-definite even under collinearity
			H[c][c] += lambda;
		}
		const Hinv = invert(H);
		const delta = new Array<number>(m).fill(0);
		for (let i = 0; i < m; i++) {
			let d = 0;
			for (let j = 0; j < m; j++) d += Hinv[i][j] * g[j];
			delta[i] = d;
		}
		// backtracking: halve the step until the loss decreases
		const cur = loss(theta);
		let s = 1;
		for (let bt = 0; bt < 40; bt++) {
			for (let i = 0; i < m; i++) cand[i] = theta[i] - s * delta[i];
			if (loss(cand) <= cur) break;
			s *= 0.5;
		}
		let step = 0;
		for (let i = 0; i < m; i++) {
			const d = s * delta[i];
			theta[i] -= d;
			if (Math.abs(d) > step) step = Math.abs(d);
		}
		if (step < 1e-9) break; // converged
	}
	const b = new Array<number>(n).fill(0);
	for (let k = 0; k < n; k++) if (k !== ti) b[k] = theta[col[k]];
	return b;
}
