#!/usr/bin/env bash
# Build .dbwork/jambu.db from the version of the data that data-version.json names: fetch the tables
# and the sound laws of that commit of moli-mandala/data into .dbwork/data, then compile them. Needs
# Git LFS, Python 3 and about 5 GB of memory. Tables that are already there are not fetched again,
# which matters: the largest (370 MB) is in Git LFS, whose downloads GitHub limits per month and
# repository.
set -euo pipefail
cd "$(dirname "$0")/.."

commit=$(node -p 'JSON.parse(fs.readFileSync("data-version.json", "utf8")).commit')
tables=.dbwork/data
if [ ! -f "$tables/.git/HEAD" ]; then # GitHub's build may have put its Git LFS files there already
	git init --quiet "$tables"
	git -C "$tables" remote add origin https://github.com/moli-mandala/data
	git -C "$tables" lfs install --local --skip-smudge
fi
git -C "$tables" config lfs.fetchexclude 'cldf/alignments.csv*' # sounds side by side, of no use to the site
git -C "$tables" sparse-checkout set cldf sound_laws
git -C "$tables" fetch --quiet --depth 1 --filter=blob:none origin "$commit"
git -C "$tables" checkout --quiet --force --detach FETCH_HEAD
git -C "$tables" lfs pull --include 'cldf/*'
if [ -f "$tables/large_tables.py" ]; then # the large tables are stored packed since version 50
	python3 "$tables/large_tables.py" unpack
fi
# Files of an older version go, so that what GitHub keeps from one build to the next does not grow.
current=$(git -C "$tables" grep -h '^oid sha256:' HEAD -- cldf | cut -d: -f2)
find "$tables/.git/lfs/objects" -type f | { grep -v -F "$current" || true; } | xargs -r rm

python3 scripts/build_static_db.py .dbwork/jambu.db --cldf "$tables/cldf"
