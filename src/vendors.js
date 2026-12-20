// 같은 회사·제품을 부르는 여러 이름. 첫 번째가 피드 주소(feeds/이름.xml)와 화면 표시에 쓰이는 대표 이름이다.
export const VENDORS = [
  ['microsoft', '마이크로소프트', '엠에스', 'ms'], ['windows server', '윈도우 서버', '윈도 서버'], ['windows', '윈도우', '윈도'], ['sql server', 'mssql'], ['microsoft office', 'ms office', 'office 365', 'microsoft 365', 'ms 오피스'], ['exchange', '익스체인지'], ['sharepoint', '셰어포인트', '쉐어포인트'],
  ['fortinet', '포티넷', 'fortigate', '포티게이트', 'fortiweb', '포티웹', 'fortios', 'fortimanager'], ['cisco', '시스코'], ['oracle', '오라클', 'weblogic', '웹로직'],
  ['sonicwall', '소닉월'], ['vmware', '브이엠웨어', 'vcenter', 'esxi'], ['tomcat', '톰캣'], ['apache', '아파치'], ['nginx', '엔진엑스'], ['barracuda', '바라쿠다'], ['adobe', '어도비'],
  ['google', '구글'], ['chrome', '크롬', 'chromium'], ['apple', '애플', 'macos', 'ios', '아이폰'], ['samsung', '삼성'], ['citrix', '시트릭스', 'netscaler', '넷스케일러'],
  ['ivanti', '이반티'], ['palo alto', '팔로알토', 'pan-os', 'globalprotect'], ['linux', '리눅스'], ['android', '안드로이드'], ['wordpress', '워드프레스'], ['drupal', '드루팔'],
  ['gitlab', '깃랩'], ['github', '깃허브'], ['acronis', '아크로니스'], ['check point', '체크포인트'], ['sap', '에스에이피', '넷위버', 'netweaver'], ['juniper', '주니퍼'], ['f5', 'big-ip'],
  ['veeam', '빔 백업'], ['atlassian', '아틀라시안', 'confluence', '컨플루언스', 'jira', '지라'], ['node.js', '노드js', 'nodejs', 'npm'], ['docker', '도커'], ['kubernetes', '쿠버네티스'],
  ['php'], ['python', '파이썬'], ['java', '자바', 'openjdk', 'jdk'], ['spring framework', 'spring boot', 'spring security', '스프링 프레임워크', '스프링부트'], ['openssl'], ['mysql'], ['mariadb'], ['postgresql', 'postgres'], ['mongodb', '몽고db'], ['redis', '레디스'],
  ['ubuntu', '우분투'], ['centos'], ['red hat', 'rhel', '레드햇'], ['jenkins', '젠킨스'], ['firefox', '파이어폭스', 'mozilla', '모질라'], ['trend micro', '트렌드마이크로'], ['solarwinds', '솔라윈즈'], ['zimbra', '짐브라', 'synacor'],
  ['mitel', '마이텔'], ['d-link', '디링크'], ['zyxel', '자이젤'], ['sophos', '소포스'], ['moveit', '무브잇'],
  ['aws', '아마존웹서비스', '아마존 웹 서비스'], ['zoom', '줌 클라이언트'], ['synology', '시놀로지'], ['qnap', '큐냅'], ['ahnlab', '안랩'], ['genians', '지니언스'], ['hancom', '한컴', '한글과컴퓨터'],
];
export const slug = (name) => name.replace(/[^a-z0-9]+/g, '-');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 영문 이름은 낱말 단위로만 찾는다. 예: 'sap'이 'disappear'에 걸리지 않게 한다.
// 짧은 우리말 이름은 다른 낱말의 일부일 때가 많다. 예: 애플리케이션, 쿠도커뮤니케이션, 효성에프엠에스. 삼성증권 같은 계열사는 제품이 아니다.
const NOT_AFTER = { 애플: '(?!리케이션|릿)', 자바: '(?!스크립트)', 삼성: '(?!증권|화재|생명|카드|물산|중공업|서울|병원|의료원|바이오|자산|웰스토리|sds|에스디에스)' };
const korean = (w) => (w.length > 3 ? escapeRe(w) : `(?:(?<![가-힣])|(?<=한국))${escapeRe(w)}${NOT_AFTER[w] ?? ''}`);
// 시스코 장비의 운영체제 이름도 IOS라 애플의 iOS와 구분한다.
const one = (w) => (w === 'ios' ? '(?<![a-z0-9]|cisco |cisco ios and |cisco ios, )ios(?![a-z0-9]| x[er])' : /^[\x00-\x7f]+$/.test(w) ? `(?<![a-z0-9])${escapeRe(w)}${w.length > 4 ? '' : '(?![a-z0-9])'}` : korean(w));
export const vendorRe = (names) => new RegExp(names.map(one).join('|'), 'i');

const ODD = /^(?:에스에이피|넷위버|빔 백업|ms 오피스|노드js|몽고db)$/;
const NAMES = { php: 'PHP', aws: 'AWS', f5: 'F5', sap: 'SAP', qnap: 'QNAP', vmware: 'VMware', sonicwall: 'SonicWall', sharepoint: 'SharePoint', github: 'GitHub', gitlab: 'GitLab', mongodb: 'MongoDB', mariadb: 'MariaDB', mysql: 'MySQL', postgresql: 'PostgreSQL', openssl: 'OpenSSL', moveit: 'MOVEit', wordpress: 'WordPress', solarwinds: 'SolarWinds', ahnlab: 'AhnLab', centos: 'CentOS', nginx: 'nginx', 'sql server': 'SQL Server' };
// 화면에 쓸 이름. 우리말 표기가 있으면 영어 이름을 괄호로 붙인다.
export function label(names) {
  const en = NAMES[names[0]] ?? names[0].replace(/(^|[ -])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  const ko = names.find((n) => /^[가-힣 ]+$/.test(n) && !ODD.test(n));
  return ko ? `${ko}(${en})` : en;
}
export const productFile = (names) => `product-${slug(names[0])}.html`;

// 어느 제품 이야기인지 볼 때 읽는 글: 기사 제목과 CVE의 제품 이름.
export const issueText = (i) => [...i.articles.map((a) => a.title), ...i.cves.map((c) => i.info?.[c]?.product ?? '')].join(' ');
const ALL = VENDORS.map((names) => [names, vendorRe(names)]);
export const productsOf = (i) => { const t = issueText(i); return ALL.filter(([, re]) => re.test(t)).map(([names]) => names); };
