#!/usr/bin/env bash
# Build .dbwork/jambu.db from the version of the data that data-version.json names: fetch the tables
# and the sound laws of that commit of moli-mandala/data into .dbwork/data, then compile them. Needs
# Python 3 and about 5 GB of memory. Tables that are already there are not fetched again.
#
# The data repository keeps its largest tables in pieces since January 3, 2027. Up to version 49 they
# are in Git LFS, whose downloads GitHub limits per month. What is marked so below goes with them.
set -euo pipefail
cd "$(dirname "$0")/.."

commit=$(node -p 'JSON.parse(fs.readFileSync("data-version.json", "utf8")).commit')
tables=.dbwork/data
if [ ! -f "$tables/.git/HEAD" ]; then # GitHub's build may have put its Git LFS files there already
	git init --quiet "$tables"
	git -C "$tables" remote add origin https://github.com/moli-mandala/data
	git -C "$tables" lfs install --local --skip-smudge # LFS
fi
git -C "$tables" config lfs.fetchexclude 'cldf/alignments.csv*' # LFS: sounds side by side, of no use to the site
git -C "$tables" sparse-checkout set cldf sound_laws
git -C "$tables" fetch --quiet --depth 1 --filter=blob:none origin "$commit"
git -C "$tables" checkout --quiet --force --detach FETCH_HEAD
if git -C "$tables" cat-file -e HEAD:cldf/forms.csv 2>/dev/null; then # LFS
	git -C "$tables" lfs pull --include 'cldf/*'
	# Files of an older version go, so that what GitHub keeps from one build to the next does not grow.
	current=$(git -C "$tables" grep -h '^oid sha256:' HEAD -- cldf | cut -d: -f2)
	find "$tables/.git/lfs/objects" -type f | { grep -v -F "$current" || true; } | xargs -r rm
else
	rm -rf "$tables/.git/lfs/objects"
	python3 "$tables/large_tables.py" unpack
fi

python3 scripts/build_static_db.py .dbwork/jambu.db --cldf "$tables/cldf"
