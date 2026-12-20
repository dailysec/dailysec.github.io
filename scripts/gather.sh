#!/usr/bin/env bash
# 기사만 미리 모아 pool 브랜치에 둔다. 지난 내용은 필요 없어 커밋 하나로 덮어쓴다. 브리핑 기록(data 브랜치)과 사이트는 건드리지 않는다.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data
if git fetch -q --depth 1 origin pool; then git show FETCH_HEAD:pool.json > data/pool.json; fi
# 매시간 불리지만 세 시간에 한 번만 모은다.
if node -e "process.exit(Date.now() - (JSON.parse(require('fs').readFileSync('data/pool.json')).savedAt ?? 0) < 2.5 * 3600e3 ? 0 : 1)" 2>/dev/null; then
  echo '최근에 모아서 건너뜁니다.'; exit 0
fi
node src/pool.js

blob="$(git hash-object -w data/pool.json)"
tree="$(printf '100644 blob %s\tpool.json\n' "$blob" | git mktree)"
commit="$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit-tree "$tree" -m '미리 모아 둔 기사')"
git push -q --force origin "$commit:refs/heads/pool"
