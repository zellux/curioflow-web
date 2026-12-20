#!/usr/bin/env bash
set -euo pipefail

tag="v$(node -p "require('./package.json').version")"
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
if [[ "$GITHUB_REF" == refs/heads/main ]]; then
  [[ "$(git log -1 --format=%s)" == "chore(release): bump Web to ${tag#v}" ]] || exit 1
elif [[ "$GITHUB_REF" != "refs/tags/$tag" ]]; then
  echo "Expected refs/tags/$tag, got $GITHUB_REF" >&2
  exit 1
fi

image="ghcr.io/$(printf '%s' "$GITHUB_REPOSITORY" | tr '[:upper:]' '[:lower:]')"
pin="$image:sha-${GITHUB_SHA:0:7}"
if git show-ref --verify --quiet "refs/tags/$tag"; then
  [[ "$(git rev-parse "$tag^{commit}")" == "$GITHUB_SHA" ]] || {
    echo "$tag already points to a different commit" >&2
    exit 1
  }
  if gh release view "$tag" >/dev/null; then
    exit 0
  fi
fi

# A main-branch version bump has only the SHA image. Reuse it without rebuilding.
if [[ "$GITHUB_REF" == refs/heads/main ]]; then
  docker buildx imagetools create --tag "$image:$tag" "$pin"
fi
docker buildx imagetools inspect "$image:$tag" >/dev/null

previous=$(git describe --tags --match 'v[0-9]*' --abbrev=0 HEAD^)
notes=$(mktemp)
trap 'rm -f "$notes"' EXIT
{
  git log --no-merges --format='- %s' --extended-regexp --grep='^(feat|fix|perf|refactor)(\(.+\))?!?:' "$previous..HEAD"
  printf '\n### Deployment\n\n- Docker image `%s:%s`\n- Immutable deployment tag `%s`\n' "$image" "$tag" "$pin"
  git diff --diff-filter=A --name-only "$previous" HEAD -- 'prisma/postgres/migrations/*/migration.sql' |
    awk -F/ '{printf "- Database migration `%s`\n", $4}'
  printf '\n[Docker deployment guide](https://github.com/%s/blob/%s/docs/docker-deployment.md)\n' "$GITHUB_REPOSITORY" "$tag"
} >"$notes"

# GitHub creates the missing Git tag at this exact commit for a main release.
gh release create "$tag" --target "$GITHUB_SHA" --title "Curioflow Web $tag" --notes-file "$notes"
