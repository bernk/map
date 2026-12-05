#!/usr/bin/env bash
# Build the app from the current commit and publish it to the gh-pages branch, which GitHub Pages
# serves as-is (at the custom domain in that branch's CNAME file, which this script keeps).
#
#   npm run deploy
#
# Optional environment:
#   PAGES_REMOTE   remote URL or path to push to (default: origin's URL)
#   PAGES_BRANCH   branch to publish to (default: gh-pages)
#   DEPLOY_TRAILER extra paragraph appended to the deploy commit message
set -euo pipefail
cd "$(dirname "$0")/.."

remote="${PAGES_REMOTE:-$(git remote get-url origin)}"
branch="${PAGES_BRANCH:-gh-pages}"

if [[ -n "$(git status --porcelain)" ]]; then
  echo "deploy: commit or stash your changes first, so the site matches a commit." >&2
  exit 1
fi
src="$(git rev-parse --short HEAD)"

npm run build

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
if git ls-remote --exit-code --heads "$remote" "$branch" >/dev/null; then
  git clone -q --depth 1 --branch "$branch" "$remote" "$work"
else
  git init -q -b "$branch" "$work"
  git -C "$work" remote add origin "$remote"
fi

# Replace everything except git metadata and the custom-domain file.
find "$work" -mindepth 1 -maxdepth 1 ! -name .git ! -name CNAME -exec rm -rf {} +
cp -r dist/. "$work"/
touch "$work/.nojekyll" # serve files as-is, without Jekyll processing

git -C "$work" add -A
if git -C "$work" diff --cached --quiet; then
  echo "deploy: $branch already matches $src; nothing to publish."
  exit 0
fi
git -C "$work" commit -q -m "Deploy $src" ${DEPLOY_TRAILER:+-m "$DEPLOY_TRAILER"}
git -C "$work" push -q "$remote" "HEAD:$branch"
echo "deploy: published $src to $branch."
