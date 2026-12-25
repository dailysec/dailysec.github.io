# 보안 데일리 브리핑

국내외 보안 사이트의 공개 피드를 모아 하루치 이슈를 웹사이트와 Markdown으로 정리합니다. Node.js 18 이상이 필요합니다.

```powershell
npm install
npm run brief
```

브리핑은 `briefings/날짜.md`와 `briefings/날짜.json`에, 웹사이트는 `_site`에 만들어집니다. `_site/index.html`을 열면 볼 수 있습니다(검색은 웹에 올린 사이트에서만 됩니다).

- 기본 범위는 최근 24시간입니다. 며칠 쉬었다면 마지막 실행 이후부터, 최대 7일치를 모읍니다.
- 범위를 직접 정하려면 `node src/index.js --hours=48`처럼 실행합니다.
- 같은 날 다시 실행하면 앞서 실은 기사를 유지하고, 새로 들어온 이슈를 표시합니다.
- 이전 날짜의 브리핑에 나온 기사는 다시 나오지 않습니다. 기록은 `data/state.json`에 있습니다.
- 일부 사이트 수집에 실패하면 브리핑 위쪽에 표시하고, 모두 실패하면 파일을 만들지 않고 종료 코드 1로 끝납니다.

## 뉴스 말고 있는 기능

- 내 점검(`my.html`): 쓰는 제품의 악용 취약점(CISA KEV)과 지원 종료일(endoflife.date), 조치 목록, CSV와 백업
- 유출 사고(`incidents.html`), 일정(`calendar.html`, `calendar.ics`), 사고 대응(`respond.html`)
- 검색 화면에 CVE 번호를 끝까지 입력하면 브라우저가 CVE.org와 FIRST에 직접 조회합니다.
- 악용 취약점과 지원 종료 자료는 수집할 때 `data/reference.json`에 저장합니다. 내려받지 못하면 지난번 자료를 씁니다.
- 신고 기한과 근거 조문은 `src/tools.js`의 `respondPage`와 `web/tools.js`의 `dues`에 있습니다. 2026년 12월 20일 현행 조문 기준이므로 법이 바뀌면 두 곳을 함께 고치고 확인한 날짜도 바꾸세요.

## AI 브리핑 (AI 최신 뉴스)

사이트 맨 위의 큰 메뉴에서 보안 브리핑과 AI 브리핑을 오갑니다. AI 브리핑은 국내외 매체와 AI 회사의 발표를 매일 아침 8시에 함께 모아 주제별로 보여 줍니다. 유료 AI는 쓰지 않습니다.

- 출처는 `sources-ai.json`입니다. `"only":"ai"`인 종합 매체는 제목에 AI 관련 말이 있는 기사만 씁니다.
- `src/ai-run.js`가 기사를 `ai-briefings/날짜.json`에 저장하고, `src/ai-pages.js`가 화면을 만듭니다.
- 묶기·분류·순서 규칙과 회사·주제 이름은 `src/ai-news.js`에 있습니다. 고치면 지난 날짜에도 적용됩니다.

## 금융·신용 업계 화면

금융 전문지와 경제지, 금융 당국 게시판 24곳(`sources-fin.json`)에서 신용정보, 결제·전자금융, 금융 규제, 금융권 사고 기사를 매일 모읍니다(`node src/ai-run.js --kind=fin`, 저장은 `fin-briefings/날짜.json`). 종합 매체는 제목에 관련 낱말이 있는 기사만 씁니다(`src/collect.js`의 `FIN`).
날짜별 화면 `fin-날짜.html`은 같은 소식을 묶어 나이스 그룹, 동종 업계, 신용평가·신용정보, 정보보호·유출 사고, 결제·전자금융, 금융 규제, 금융권 AI·디지털, 금융권 동향으로 나눕니다(`src/fin-groups.js`). `fin-recent.html`은 보안·AI 브리핑에 실린 관련 소식까지 30일치를 묶음별로 모읍니다. RSS는 `fin-feed.xml`입니다.

지난 날짜는 `node src/news-backfill.js --kind=fin --from=2026-11-01 --to=2026-12-22`로 채웁니다(AI 브리핑은 `--kind=ai`). 실제로 수집한 날은 건드리지 않고, 채워 넣은 날에는 빠진 기사만 보탭니다.

## PC에 자료로 내려받기

```powershell
npm run prep
```

`data` 브랜치의 기록 전체로 `prep/` 폴더에 주제별 Markdown 파일과 엑셀용 `전체 목록.csv`를 만듭니다. 이 PC의 기록을 쓰려면 `node scripts/prep.js --local`. `prep/`은 저장소에 올라가지 않습니다.

## 임원 보고용 리포트

`report.html`에 최근 7일, 이번 달, 지난주와 그 이전 기간의 요약이 있습니다. `src/report.js`가 집계하고 `src/report-page.js`가 화면과 CSV·JSON(`report-data/`)을 만듭니다.
PDF는 `node src/pdf.js`가 같은 화면을 크롬으로 인쇄해 `_site`에 저장합니다. 클라우드에서는 사이트를 만든 뒤 자동으로 실행됩니다. 크롬 위치가 다르면 `CHROME_PATH`로 알려 주세요. PDF를 만들지 못하면 다운로드 버튼만 빠지고 사이트는 그대로 게시됩니다.

## 지난 날짜 채우기

```powershell
node src/backfill.js --from=2026-12-01 --to=2026-12-19
```

매체의 기사 목록과 피드에서 지난 기사를 찾아 날짜별 브리핑을 만듭니다(`src/archive.js`). 실제로 운영한 날은 덮어쓰지 않고, RSS로도 보내지 않습니다.
BleepingComputer와 Help Net Security는 지난 글의 자동 수집을 막아 피드에 남은 글만 씁니다. 웹에 올리려면 만든 파일을 `data` 브랜치의 `briefings`에 넣으세요.

## AI 한국어 요약 (선택, 유료, 기본 꺼짐)

`--ai`를 붙여 실행할 때만 동작합니다: `node src/index.js --ai`. 매일 자동 실행은 AI를 쓰지 않습니다.

Claude API로 제목 번역, 요약, 총평, 같은 사건 묶기를 합니다. 사용료는 Claude Console 계정에 청구됩니다.
아래 명령을 터미널에서 실행하고, 물어볼 때 키를 붙여넣으세요.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\set-api-key.ps1
```

- 키는 Windows 사용자 계정으로 암호화되어 `data/api-key.txt`에 저장됩니다. 다른 PC나 계정에서는 풀 수 없습니다. 지우려면 이 파일을 삭제하세요.
- 키가 없으면 AI 단계를 건너뜁니다. 호출에 실패하면 이유를 표시하고 기본 브리핑을 만듭니다.
- 같은 내용으로 다시 실행하면 저장된 결과를 써서 비용이 들지 않습니다. 실행마다 토큰 수와 예상 비용이 `logs`에 남습니다.
- 모델, 지시문, 하루 최대 처리 건수는 `src/ai.js` 위쪽에 있습니다.

## 고치기

- 사이트 추가·삭제: `sources.json` (RSS 주소를 넣으면 됩니다. `weight`는 중요도 가산점, `kind`는 공식·연구·언론 구분입니다.)
- 특정 제목 빼기: `skip`, 종합지에서 보안 기사만 고르기: `only`. 둘 다 `sources.json`에 정규식으로 적습니다.
- 진행 상태, 피해 규모, 할 일 문구: `src/facts.js`
- 제품의 한글·영문 이름과 제품별 RSS: `src/vendors.js`
- 중요도·분류 규칙: `src/analyze.js`의 `RULES`, `THRESHOLD`, `CATEGORIES`
- 화면: `src/pages.js`, `src/chart.js`(그래프), `src/tools.js`, `web/style.css`, `web/app.js`, `web/tools.js`. 지난 브리핑도 JSON에서 다시 그리므로 함께 바뀝니다.
- 테스트: `npm test`

## 한계

- 중요도는 키워드, 보도 매체 수, CISA의 악용 확인 목록(KEV), CVSS(CVE.org), EPSS(FIRST)로 매긴 점수라 틀릴 수 있습니다. 점수표는 사이트의 안내 화면에 있습니다.
- 진행 상태와 피해 규모는 제목과 소개문의 표현에서 읽어 냅니다. 할 일은 공격 조건과 유출 항목에 맞춘 일반 안내이며 공식 권고를 대신하지 않습니다.
- 기사 수정은 피드에 남아 있는 동안만 알아챕니다. 기사 삭제는 확인하지 않습니다.
- 관심 제품과 처리 상태는 브라우저에만 저장되어 다른 기기와 공유되지 않습니다.
- 같은 사건 묶기는 겹치는 드문 단어로 판단하므로, 한국어 기사와 영어 기사가 따로 나올 수 있습니다.
- AI 요약은 기사 본문이 아니라 피드의 소개문을 바탕으로 하며, 틀릴 수 있습니다.
- AI를 쓰지 않으면 소개문 앞부분이 그대로 나오고, 영문 기사는 번역되지 않습니다.

## 매일 자동 실행 (Windows)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\register-task.ps1 -At 08:00
```

작업 스케줄러에 `SecurityBriefing`으로 등록됩니다. 시간을 바꾸거나 폴더를 옮겼으면 다시 실행하세요.
PC에 로그인된 상태에서 실행되고, 그 시각에 꺼져 있었다면 다음에 켜고 로그인했을 때 실행됩니다.
실행 기록은 `logs/날짜.log`에 30일간 남습니다. 해제하려면:

```powershell
Unregister-ScheduledTask -TaskName SecurityBriefing
```

## 클라우드 실행과 웹페이지

GitHub Actions가 매일 아침 8시(한국 시간)에 브리핑을 만들어 https://dailysec.github.io/ 에 게시합니다.

- 갱신이 끝나면 `next.yml`이 저장소 설정의 `refresh-wait` 환경(대기 60분)에서 기다리기를 되풀이하다가 8시에 다음 갱신을 시작합니다. GitHub 예약 실행(cron)이 이 저장소에서 돌지 않아 만든 방식이고, cron은 예비로 남겨 두었습니다.
- 시각 바꾸기: `scripts/when.js`의 `SHIFT`(예비 cron은 `daily.yml`)
- 피드에서 사라지는 기사를 놓치지 않게 `scripts/gather.sh`가 세 시간마다 기사만 `pool` 브랜치에 모아 두고(3일치), 아침 브리핑이 함께 씁니다.
- 8시 갱신이 실패하면 약 한 시간 간격으로 다시 시도합니다.
- 멈추기: Actions에서 "다음 갱신 예약"과 "보안 브리핑"을 Disable workflow
- 이어지던 갱신이 끊기면 "보안 브리핑"을 한 번 실행하면 다시 이어집니다.

- 구독: `feed.xml`(매일 브리핑), `urgent.xml`(긴급 이슈), `domestic.xml`(국내), `sector.xml`(금융·공공), `vulns.xml`(취약점), `feeds/제품.xml`
- 바로 실행: 저장소의 Actions → 보안 브리핑 → Run workflow
- 설정: `.github/workflows/daily.yml`, 실행 순서: `scripts/cloud-run.sh`
- 지난 브리핑(180일)과 실행 기록은 `data` 브랜치에 저장됩니다.
- 모든 사이트 수집에 실패하면 실행이 실패로 표시되고, 웹페이지는 이전 내용을 유지합니다.
