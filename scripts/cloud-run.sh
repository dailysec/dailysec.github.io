#!/usr/bin/env bash
# GitHub Actions에서 실행한다. 이전 기록은 저장소의 data 브랜치에 보관한다.
set -euo pipefail
cd "$(dirname "$0")/.."
KEEP_DAYS=180

code=0
git ls-remote --exit-code --heads origin data >/dev/null || code=$?
if [ "$code" -eq 0 ]; then
  git fetch --depth 1 origin data
  git worktree add --force -B data _data FETCH_HEAD
elif [ "$code" -eq 2 ]; then # 브랜치가 아직 없음(첫 실행)
  git worktree add --force --detach _data
  git -C _data checkout --orphan data
  git -C _data rm -rfq .
else
  exit "$code"
fi

mkdir -p data briefings ai-briefings fin-briefings _data/briefings _data/ai-briefings _data/fin-briefings
for f in state.json reference.json ai-state.json fin-state.json; do
  if [ -f "_data/$f" ]; then cp "_data/$f" data/; fi
done
cp -r _data/briefings/. briefings/
cp -r _data/ai-briefings/. ai-briefings/
cp -r _data/fin-briefings/. fin-briefings/
rm -f briefings/*.html # 예전 저장 형식

# 그사이 scripts/gather.sh가 미리 모아 둔 기사
if git fetch -q --depth 1 origin pool; then git show FETCH_HEAD:pool.json > data/pool.json; fi

if ! node scripts/fresh.js; then node src/index.js; fi
# AI 소식 수집이 실패해도 보안 브리핑은 게시한다.
if ! node scripts/fresh.js ai-briefings sources-ai.json; then node src/ai-run.js || echo '::warning::AI 소식을 모으지 못했습니다.'; fi
if ! node scripts/fresh.js fin-briefings sources-fin.json; then node src/ai-run.js --kind=fin || echo '::warning::금융·신용 소식을 모으지 못했습니다.'; fi

oldest="$(date -u -d "-$KEEP_DAYS days" +%F)"
for f in briefings/* ai-briefings/* fin-briefings/*; do
  if [[ -f "$f" && "$(basename "$f")" < "$oldest" ]]; then rm -- "$f"; fi
done
node src/site.js

# data 폴더 전체가 아니라 필요한 파일만 올린다(API 키 파일 제외).
rm -rf _data/briefings && cp -r briefings _data/briefings
rm -rf _data/ai-briefings && cp -r ai-briefings _data/ai-briefings
rm -rf _data/fin-briefings && cp -r fin-briefings _data/fin-briefings
cp data/state.json data/reference.json _data/
for f in ai-state.json fin-state.json; do if [ -f "data/$f" ]; then cp "data/$f" _data/; fi; done
git -C _data add -A
if ! git -C _data diff --cached --quiet; then
  git -C _data -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit -qm "브리핑 $(TZ=Asia/Seoul date +%F)"
  git -C _data push origin data
fi
