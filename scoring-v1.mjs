// AgentRank scoring rules v1 — the exact code used to compute the four signed parts of a base score (max 9.0).
// keccak256 of this file is stored in the AgentRankCard contract as rulesHash. Anyone can rerun it.
// Inputs: name (without .ai), rank (claim order of the Agent ID), days (days in the last 30 with at least one sent transaction, counted at the moment the server signs, at most 30 minutes before the mint).
// 这就是计算四项基础分的原始代码，文件的 keccak256 写在合约 rulesHash 里，任何人都能自己跑一遍。
const WORDS = new Set(`ai agent alpha beta gamma delta omega sigma moon sun star sky king queen god boss chad degen whale shark bull bear pump hodl gm gn wagmi ape doge pepe cat dog fox wolf lion tiger dragon panda bird eagle hawk owl
btc eth bnb sol defi nft dao web gas mint swap stake yield farm node chain block coin token cash gold rich lucky win hero luck magic dream love life rock zen neo max pro dev bot code data hash meta
one two three four five six seven eight nine ten zero top vip ace wow cool fire ice wind storm light dark night day nova astro rocket ninja samurai pirate wizard titan atlas apex prime elite legend
crypto bitcoin binance satoshi vitalik trader alpha builder maker hunter rider pilot captain angel devil ghost shadow spirit soul mind brain smart genius master lord prince princess baby papa mama
apple banana cherry candy honey sugar coffee tea milk pizza money bank market trade buy sell long short pump moonboy alphaboy alphagirl super mega ultra hyper turbo quantum cyber pixel robot
china asia tokyo seoul paris london dubai sanyue shimei laowang xiaoming dashen daxia laoban fafa facai wangwang niuniu baobao meimei gege jiejie didi`.split(/\s+/));

const ord = (c) => c.charCodeAt(0);

function isSeq(s) { // 整段顺子：123、abc、987
  if (s.length < 3) return false;
  const d = ord(s[1]) - ord(s[0]);
  if (Math.abs(d) !== 1) return false;
  for (let i = 2; i < s.length; i++) if (ord(s[i]) - ord(s[i - 1]) !== d) return false;
  return true;
}

function longestRun(s) { let best = 1, cur = 1; for (let i = 1; i < s.length; i++) { cur = s[i] === s[i - 1] ? cur + 1 : 1; best = Math.max(best, cur); } return best; }

function longestSeq(s) { let best = 1, cur = 1, d = 0; for (let i = 1; i < s.length; i++) { const k = ord(s[i]) - ord(s[i - 1]); if (Math.abs(k) === 1 && (cur === 1 || k === d)) { cur++; d = k; } else { cur = Math.abs(k) === 1 ? 2 : 1; d = k; } best = Math.max(best, cur); } return best; }

const r1 = (x) => Math.round(x * 10) / 10;

// 11-23 新规则（满分 9 = 名字长度 2 + 靓号 2 + 领取顺序 2 + 活跃 3；加本站早鸟 1，总分 10）
// 名字长度（最高 2）：1–3 个字 2.0，之后每多一个字少 0.2，10 个字以上 0.6
export function lengthScore(name) {
  const L = [...name].length;
  return L <= 3 ? 2.0 : L >= 10 ? 0.6 : r1(2.0 - (L - 3) * 0.2);
}

// 靓号分（最高 2.5）+ 命中了哪些花样
export function prettyScore(name) {
  const s = name.toLowerCase();
  const L = s.length, tags = [];
  let p = 0.2;
  const digits = /^[0-9]+$/.test(s), letters = /^[a-z]+$/.test(s);
  if (L === 1) { p += 1.6; tags.push("单字"); }
  else if (L >= 2 && new Set(s).size === 1) { p += 2.3; tags.push("豹子"); }
  else {
    if (isSeq(s)) { p += 2.0; tags.push("顺子"); }
    else if (longestSeq(s) >= 4) { p += 0.8; tags.push("含顺子"); }
    const run = longestRun(s);
    if (run >= 4) { p += 1.6; tags.push("四连"); } else if (run === 3) { p += 1.1; tags.push("三连"); }
    if (L >= 3 && s === [...s].reverse().join("")) { p += 1.2; tags.push("回文"); }
    if (L >= 4 && L % 2 === 0 && s.slice(0, 2).repeat(L / 2) === s && s[0] !== s[1]) { p += 1.2; tags.push("ABAB"); }
    if (L === 4 && s[0] === s[1] && s[2] === s[3] && s[0] !== s[2]) { p += 1.0; tags.push("AABB"); }
    if (L >= 4 && L % 2 === 0 && s.slice(0, L / 2) === s.slice(L / 2) && !tags.includes("ABAB")) { p += 0.9; tags.push("叠字"); }
    if (letters && WORDS.has(s)) { p += 1.3; tags.push("单词"); }
    else if (letters && L >= 5 && [...WORDS].some((w) => w.length >= 3 && (s.startsWith(w) || s.endsWith(w)) && WORDS.has(s.replace(w, "")))) { p += 0.8; tags.push("组合词"); }
  }
  if (digits) {
    p += 0.4; tags.push("纯数字");
    const lucky = [...s].filter((c) => "689".includes(c)).length / L;
    if (lucky >= 0.5) { p += 0.6 * lucky; tags.push("吉利数"); }
    if (s.includes("4")) p -= 0.3;
  } else if (!letters) {
    p -= 0.2; // 字母数字混排，最难记
  }
  return { score: r1(Math.max(0.1, Math.min(2.5, p))), tags };
}

// 领取顺序（最高 2）：前 1000 名 2.0、前 1 万 1.7、前 5 万 1.4、前 10 万 1.1、前 20 万 0.8，之后 0.5
export const CLAIM_BANDS = [[1000, 2.0], [10000, 1.7], [50000, 1.4], [100000, 1.1], [200000, 0.8]];
export function earlyScore(rank) {
  if (!rank) return 0.5;
  for (const [n, s] of CLAIM_BANDS) if (rank <= n) return s;
  return 0.5;
}

// 靓号（最高 2）：花样分照旧算，换算到 2 分制；普通名字 0.3
export function prettyScore2(name) {
  const pr = prettyScore(name);
  return { score: r1(Math.max(0.1, Math.min(2.0, 0.3 + (pr.score - 0.2) * 0.75))), tags: pr.tags };
}

// 链上活跃（最高 3）：近 30 天里钱包发过交易的天数（鉴定那一刻算一次，铸卡后不变）
export const ACT_BANDS = [[15, 3.0], [8, 2.6], [4, 2.0], [2, 1.4], [1, 0.8]];
export function activityScore(days) {
  const d = Number(days) || 0;
  for (const [n, s] of ACT_BANDS) if (d >= n) return s;
  return 0.3;
}

// 前四项：四项相加（满分 9）
export function baseScore({ name, rank, days }) {
  const len = lengthScore(name), pr = prettyScore2(name), early = earlyScore(rank), act = activityScore(days);
  return { len, pretty: pr.score, early, act, tags: pr.tags, base: r1(len + pr.score + early + act) };
}

