// 鉴定卡（11-23 版）：铸造、档位线、早鸟分、灵魂绑定、卡跟着 Agent ID 走、补鉴（只在规则升级后、每版一次、只升不降）、owner 权限
import { EVM } from "@ethereumjs/evm";
import { Block } from "@ethereumjs/block";
import { Address, hexToBytes, bytesToHex } from "@ethereumjs/util";
import { ethers } from "ethers";
import fs from "fs";
let rn = 1; const P = (b) => { b = Number(b); const o = [0, 0, 0, 0]; [20, 20, 20, 30].forEach((m, i) => { o[i] = Math.min(m, b); b -= o[i]; }); o[3] += b; return o; };   // 把总基础分拆成四项
const C = "build/";
const J = (f) => JSON.parse(fs.readFileSync(f));
const RANK = J(C + "AgentRankCard.json"), MOCK = J("build/Mock.json");
const evm = await EVM.create();
const CHAIN = Number(evm.common.chainId());
const iR = new ethers.Interface(RANK.abi), iM = new ethers.Interface(MOCK.abi);
const A = (h) => new Address(hexToBytes(h));
let ok = 0, bad = 0, now = 1_800_000_000n, bn = 1000n;
const check = (c, msg) => { if (c) ok++; else { bad++; console.log("✗", msg); } };
const blk = () => Block.fromBlockData({ header: { number: bn, timestamp: now } }, { common: evm.common });
const HUBJ = JSON.parse(fs.readFileSync("build/AgentRankHub.json")), ALLJ = JSON.parse(fs.readFileSync("build/MockAll.json"));
const iHub = new ethers.Interface(HUBJ.abi); let hubGo = 0;
const hubDep = ethers.Wallet.createRandom().address;
const rawDep = async (bc) => { const r = await evm.runCall({ caller: A(hubDep), data: hexToBytes(bc), gasLimit: 30_000_000n, block: blk() }); return r.createdAddress.toString(); };
const hubAll = await rawDep(ALLJ.bytecode);
const HUB = await rawDep(HUBJ.bytecode + new ethers.AbiCoder().encode(["address", "string"], [hubAll, "x"]).slice(2));
const onHub = new Set();
async function reg(a) { const r = await evm.runCall({ caller: A(hubDep), to: A(HUB), data: hexToBytes(iHub.encodeFunctionData("setModule", [ethers.encodeBytes32String("m" + onHub.size), a, ""])), gasLimit: 1_000_000n, block: blk() }); if (r.execResult.exceptionError) throw new Error("setModule"); onHub.add(a.toLowerCase()); }
// 除了部署者（owner 操作、只读），所有人都走总入口；结果拆一层，报错原样
async function runVia(o, skip) {
  const to = o.to?.toString().toLowerCase(), from = o.caller.toString().toLowerCase();
  if (!process.env.DIRECT && to && onHub.has(to) && !skip.has(from)) {
    hubGo++;
    const r = await evm.runCall({ ...o, to: A(HUB), data: hexToBytes(iHub.encodeFunctionData("go", [to, bytesToHex(o.data)])), gasLimit: o.gasLimit });
    if (!r.execResult.exceptionError) r.execResult.returnValue = hexToBytes(iHub.decodeFunctionResult("go", r.execResult.returnValue)[0]);
    return r;
  }
  return evm.runCall(o);
}

async function deploy(art, types, args, from) {
  bn++;
  const r = await evm.runCall({ caller: A(from), data: hexToBytes(art.bytecode + (types ? new ethers.AbiCoder().encode(types, args).slice(2) : "")), gasLimit: 30_000_000n, block: blk() });
  if (r.execResult.exceptionError) throw new Error("deploy failed");
  const at = r.createdAddress.toString(); if (art.abi.some((x) => x.name === "hub")) await reg(at); return at;
}
async function call(to, iface, fn, args, from, expectRevert = false) {
  bn++;
  const r = await runVia({ caller: A(from), to: A(to), data: hexToBytes(iface.encodeFunctionData(fn, args)), gasLimit: 5_000_000n, block: blk() }, new Set([dep.toLowerCase()]));
  const err = r.execResult.exceptionError;
  const name = () => { try { return iface.parseError(bytesToHex(r.execResult.returnValue))?.name; } catch { return ""; } };
  if (expectRevert) { check(!!err, `${fn} 本应失败却成功`); return name(); }
  if (err) throw new Error(`${fn} 失败 ${err.error} ${name()}`);
  return { res: iface.decodeFunctionResult(fn, bytesToHex(r.execResult.returnValue)), logs: r.execResult.logs || [], gas: r.execResult.executionGasUsed };
}
const DL = 10n ** 12n;
const dep = ethers.Wallet.createRandom().address, signer = ethers.Wallet.createRandom();
const mockId = await deploy(MOCK, null, null, dep);
const rank = await deploy(RANK, ["address", "address", "string", "bytes32"], [mockId, signer.address, "https://agentrank.sanyue.ai/api/agentrank/meta/", ethers.id("rules1")], dep);
await call(rank, iR, "setHub", [HUB], dep);
const v = async (fn, args = []) => (await call(rank, iR, fn, args, dep)).res;
const dR = { name: "AgentRank", version: "1", chainId: CHAIN, verifyingContract: rank };
const tMint = { Mint: [{ name: "to", type: "address" }, { name: "agentTokenId", type: "uint256" }, { name: "parts", type: "uint8[4]" }, { name: "gender", type: "uint8" }, { name: "style", type: "uint8" }, { name: "rulesHash", type: "bytes32" }, { name: "deadline", type: "uint64" }] };
const tRev = { Review: [{ name: "to", type: "address" }, { name: "parts", type: "uint8[4]" }, { name: "ver", type: "uint8" }, { name: "deadline", type: "uint64" }] };
const mk = () => ethers.Wallet.createRandom().address;
const ev = (r, sig) => r.logs.filter((l) => bytesToHex(l[1][0]) === ethers.id(sig));
let ni = 0;
const newId = () => BigInt(ethers.keccak256(ethers.toUtf8Bytes("r" + ni++)));
const mintSig = (to, id, base, dl = DL, key = signer, gender = 1, style = 2) => key.signTypedData(dR, tMint, { to, agentTokenId: id, parts: P(base), gender, style, rulesHash: ethers.id("rules" + rn), deadline: dl });
const revSig = (to, base, ver, dl = DL, key = signer) => key.signTypedData(dR, tRev, { to, parts: P(base), ver, deadline: dl });
async function player(base = 50) {
  const u = mk(), id = newId();
  await call(mockId, iM, "set", [id, u], dep);
  const r = await call(rank, iR, "mint", [id, P(base), 1, 2, DL, await mintSig(u, id, base)], u);
  return { u, id, r };
}

// 档位线 85/72/60/48
const T = [[100, 0], [85, 0], [84, 1], [72, 1], [71, 2], [60, 2], [59, 3], [48, 3], [47, 4], [0, 4]];
for (const [s, t] of T) check((await v("tierOfScore", [s]))[0] === BigInt(t), `分数 ${s} 应是档位 ${t}`);
// 早鸟分
for (const [n, b] of [[1, 10], [100, 10], [101, 8], [500, 8], [501, 6], [2000, 6], [2001, 4], [5000, 4], [5001, 2], [20000, 2], [20001, 1]])
  check((await v("bonusOf", [n]))[0] === BigInt(b), `第 ${n} 位早鸟分应是 ${b}`);

// 铸造的各种拦截
{
  const u = mk(), id = newId(), other = mk();
  await call(mockId, iM, "set", [id, u], dep);
  check(await call(rank, iR, "mint", [id, P(50), 1, 2, now - 1n, await mintSig(u, id, 50, now - 1n)], u, true) === "Expired", "签名过期");
  check(await call(rank, iR, "mint", [id, P(91), 1, 2, DL, await mintSig(u, id, 91)], u, true) === "BadScore", "基础分不能超过 9.0");
  check(await call(rank, iR, "mint", [id, P(50), 1, 2, DL, await mintSig(other, id, 50)], other, true) === "NotAgentHolder", "不是 Agent ID 持有人不能铸");
  check(await call(rank, iR, "mint", [id, P(50), 1, 2, DL, await mintSig(u, id, 50, DL, ethers.Wallet.createRandom())], u, true) === "BadSignature", "不是网站签名");
  check(await call(rank, iR, "mint", [id, P(60), 1, 2, DL, await mintSig(u, id, 50)], u, true) === "BadSignature", "改了分数签名就对不上");
  check(await call(rank, iR, "mint", [newId(), P(50), 1, 2, DL, await mintSig(u, id, 50)], u, true), "没登记的 Agent ID 不能铸");
}

// 第一位：基础 9.0 + 早鸟 1.0 = 10.0 至臻
const p1 = await player(90);
const c1 = (await v("card", [p1.id]))[0];
check(c1.base === 90n && c1.bonus === 10n && c1.score === 100n && c1.tier === 0n && c1.mintNo === 1n && c1.ver === 1n, "第一张卡 9.0+1.0=10.0 至臻、规则第 1 版");
check([c1.early, c1.nameLength, c1.pattern, c1.activity].join() === "20,20,20,30", "四项明细存进卡里，相加等于基础分");
check(ev(p1.r, "Appraised(uint256,uint8,uint8,uint8,uint8,uint8,bytes32)").length === 1 && (await v("rulesHash"))[0] === ethers.id("rules1"), "铸卡发明细事件，规则哈希可查");
for (const bad of [[21, 0, 0, 0], [0, 21, 0, 0], [0, 0, 21, 0], [0, 0, 0, 31], [255, 255, 255, 255]]) { const u = mk(), id = newId(); await call(mockId, iM, "set", [id, u], dep);
  check(await call(rank, iR, "mint", [id, bad, 1, 2, DL, await signer.signTypedData(dR, tMint, { to: u, agentTokenId: id, parts: bad, gender: 1, style: 2, rulesHash: ethers.id("rules" + rn), deadline: DL })], u, true) === "BadScore", "单项超上限 " + bad); }
{ const u = mk(), id = newId(); await call(mockId, iM, "set", [id, u], dep); check(await call(rank, iR, "mint", [id, [10, 20, 0, 0], 1, 2, DL, await signer.signTypedData(dR, tMint, { to: u, agentTokenId: id, parts: [20, 10, 0, 0], gender: 1, style: 2, rulesHash: ethers.id("rules" + rn), deadline: DL })], u, true) === "BadSignature", "总分一样、明细换位也不行"); }
check(ev(p1.r, "Transfer(address,address,uint256)").length === 1 && ev(p1.r, "Locked(uint256)").length === 1, "铸造发 Transfer + Locked");
console.log("铸造 gas", p1.r.gas.toString());
check(await call(rank, iR, "mint", [p1.id, P(90), 1, 2, DL, await mintSig(p1.u, p1.id, 90)], p1.u, true) === "AlreadyMinted", "同一个 Agent ID 不能铸第二张");
{ const id2 = newId(); await call(mockId, iM, "set", [id2, p1.u], dep);
  check(await call(rank, iR, "mint", [id2, P(50), 1, 2, DL, await mintSig(p1.u, id2, 50)], p1.u, true) === "AlreadyMinted", "一个地址只能有一张卡"); }

// 性别和出手风格
check((await v("choiceOf", [p1.id]))[0] === 1n && (await v("choiceOf", [p1.id]))[1] === 2n && c1.gender === 1n && c1.style === 2n, "性别、风格写进卡里");
check(ev(p1.r, "Chosen(uint256,uint8,uint8)").length === 1, "铸造发选择事件");
check(await call(rank, iR, "choiceOf", [newId()], dep, true) === "NoToken", "没铸的读不到选择");
for (let g = 0; g < 2; g++) for (let st = 0; st < 4; st++) {
  const u = mk(), id = newId(); await call(mockId, iM, "set", [id, u], dep);
  const sg = await mintSig(u, id, 40, DL, signer, g, st);
  check(await call(rank, iR, "mint", [id, P(40), 1 - g, st, DL, sg], u, true) === "BadSignature", "改性别签名对不上");
  check(await call(rank, iR, "mint", [id, P(40), g, (st + 1) % 4, DL, sg], u, true) === "BadSignature", "改风格签名对不上");
}
{ const u = mk(), id = newId(); await call(mockId, iM, "set", [id, u], dep);
  check(await call(rank, iR, "mint", [id, P(40), 2, 0, DL, await mintSig(u, id, 40, DL, signer, 2, 0)], u, true) === "BadChoice", "性别只能 0/1");
  check(await call(rank, iR, "mint", [id, P(40), 0, 4, DL, await mintSig(u, id, 40, DL, signer, 0, 4)], u, true) === "BadChoice", "风格只能 0-3"); }

// 读取接口
check((await v("hasCard", [p1.u]))[0] === true && (await v("scoreOf", [p1.u]))[0] === 100n && (await v("tierOf", [p1.u]))[0] === 0n, "hasCard/scoreOf/tierOf");
const nobody = mk();
check((await v("hasCard", [nobody]))[0] === false && (await v("scoreOf", [nobody]))[0] === 0n && (await v("tierOf", [nobody]))[0] === 255n && (await v("honorOf", [nobody]))[0] === 0n, "没卡的地址");
check((await v("balanceOf", [p1.u]))[0] === 1n && (await v("ownerOf", [p1.id]))[0] === p1.u, "balanceOf/ownerOf");
check((await v("tokenURI", [p1.id]))[0] === "https://agentrank.sanyue.ai/api/agentrank/meta/" + p1.id.toString(), "元数据地址");
check((await v("contractURI", []))[0] === "https://agentrank.sanyue.ai/api/agentrank/meta/collection" && (await v("name", []))[0] === "AGENTRANK" && (await v("symbol", []))[0] === "ARC", "整套资料、总称、简称");
check((await v("locked", [p1.id]))[0] === true && (await v("supportsInterface", ["0xb45a3c0e"]))[0] === true, "ERC-5192 锁定");

// 灵魂绑定
for (const [fn, args] of [["transferFrom", [p1.u, nobody, p1.id]], ["safeTransferFrom(address,address,uint256)", [p1.u, nobody, p1.id]], ["safeTransferFrom(address,address,uint256,bytes)", [p1.u, nobody, p1.id, "0x"]], ["approve", [nobody, p1.id]], ["setApprovalForAll", [nobody, true]]])
  check(await call(rank, iR, fn, args, p1.u, true) === "Soulbound", `卡不能 ${fn}`);

// 卡跟着 Agent ID 走
const p2 = await player(70);   // 70+10=80 传说
check((await v("tierOf", [p2.u]))[0] === 1n && (await v("isLive", [p2.id]))[0] === true, "第二张 8.0 传说、有效");
await call(mockId, iM, "set", [p2.id, mk()], dep);      // Agent ID 到了别人手上
check((await v("isLive", [p2.id]))[0] === false, "Agent ID 不在手上卡就失效");
check((await v("hasCard", [p2.u]))[0] === false && (await v("scoreOf", [p2.u]))[0] === 0n && (await v("tierOf", [p2.u]))[0] === 255n && (await v("honorOf", [p2.u]))[0] === 0n, "失效后其他合约读不到");
await call(mockId, iM, "set", [p2.id, ethers.ZeroAddress], dep);  // Agent ID 被销毁（ownerOf 会报错）
check((await v("isLive", [p2.id]))[0] === false && (await v("hasCard", [p2.u]))[0] === false, "Agent ID 销毁也算失效，不会卡死");
await call(mockId, iM, "set", [p2.id, p2.u], dep);      // 回到原主
check((await v("hasCard", [p2.u]))[0] === true && (await v("tierOf", [p2.u]))[0] === 1n, "Agent ID 回来卡就恢复");

// 补鉴：没升级规则不能补鉴
const p3 = await player(55);   // 55+10=65 史诗
check((await v("tierOf", [p3.u]))[0] === 2n, "6.5 史诗");
check(await call(rank, iR, "review", [P(70), DL, await revSig(p3.u, 70, 1)], p3.u, true) === "NoReview", "规则没升级不能补鉴");
check(await call(rank, iR, "openReview", [ethers.id("rules" + ++rn)], p3.u, true) === "NotOwner", "只有 owner 能升级规则版本");
const oldU = mk(), oldId = newId(); await call(mockId, iM, "set", [oldId, oldU], dep); const oldSig = await mintSig(oldU, oldId, 50);
const ro = await call(rank, iR, "openReview", [ethers.id("rules" + ++rn)], dep);
check(await call(rank, iR, "mint", [oldId, P(50), 1, 2, DL, oldSig], oldU, true) === "BadSignature", "规则升级后旧规则的铸造签名作废");
check(ev(ro, "RulesVersion(uint8,bytes32)").length === 1 && (await v("rulesVersion"))[0] === 2n, "规则升到第 2 版");
check(await call(rank, iR, "review", [P(70), DL, await revSig(p3.u, 70, 1)], p3.u, true) === "BadSignature", "旧版本的签名不能用");
check(await call(rank, iR, "review", [P(70), DL, await revSig(p3.u, 70, 2, DL, ethers.Wallet.createRandom())], p3.u, true) === "BadSignature", "不是网站签名不能补鉴");
check(await call(rank, iR, "review", [P(55), DL, await revSig(p3.u, 55, 2)], p3.u, true) === "NoReview", "分数没涨不能补鉴");
check(await call(rank, iR, "review", [P(40), DL, await revSig(p3.u, 40, 2)], p3.u, true) === "NoReview", "分数只升不降");
check(await call(rank, iR, "review", [P(91), DL, await revSig(p3.u, 91, 2)], p3.u, true) === "BadScore", "基础分不能超过 9.0");
check(await call(rank, iR, "review", [P(70), now - 1n, await revSig(p3.u, 70, 2, now - 1n)], p3.u, true) === "Expired", "补鉴签名过期");
check(await call(rank, iR, "review", [P(70), DL, await revSig(nobody, 70, 2)], nobody, true) === "NoToken", "没卡不能补鉴");
check(await call(rank, iR, "review", [P(70), DL, await revSig(p2.u, 70, 2)], p3.u, true) === "BadSignature", "别人的签名不能用");
const honorBefore = (await v("honor", [p3.id]))[0];
const rv = await call(rank, iR, "review", [P(70), DL, await revSig(p3.u, 70, 2)], p3.u);
const c3 = (await v("card", [p3.id]))[0];
check(c3.base === 70n && c3.bonus === 10n && c3.score === 80n && c3.tier === 1n && c3.ver === 2n && c3.mintNo === 3n, "补鉴后 7.0+1.0=8.0 传说，早鸟和编号不变");
check([c3.early, c3.nameLength, c3.pattern, c3.activity].join() === P(70).join() && (await v("rulesVersion"))[0] === 2n, "补鉴后明细一起更新");
check(await call(rank, iR, "openReview", [(await v("rulesHash"))[0]], dep, true) === "BadChoice" && await call(rank, iR, "openReview", [ethers.ZeroHash], dep, true) === "BadChoice", "新规则必须换新哈希");
check(ev(rv, "Reviewed(address,uint256,uint8,uint16,uint16,uint8)").length === 1 && ev(rv, "MetadataUpdate(uint256)").length === 1, "补鉴发事件");
check(await call(rank, iR, "review", [P(80), DL, await revSig(p3.u, 80, 2)], p3.u, true) === "NoReview", "同一版只能补鉴一次");
check((await v("honor", [p3.id]))[0] === honorBefore, "补鉴不改荣誉");
// 补鉴不改批次领先人（荣誉按铸造分）
const lead = (await v("batchLeader", [1, 0]));
check(lead[0] === p1.id && lead[1] === 100n, "批次领先人还是按铸造分");
// 升级后新铸的卡直接是第 2 版，不能补鉴
const p4 = await player(50);
check((await v("card", [p4.id]))[0].ver === 2n, "新卡按当前规则版本");
check(await call(rank, iR, "review", [P(60), DL, await revSig(p4.u, 60, 2)], p4.u, true) === "NoReview", "按新规则铸的卡不能补鉴");
// 卡失效时不能补鉴
await call(rank, iR, "openReview", [ethers.id("rules" + ++rn)], dep);
await call(mockId, iM, "set", [p3.id, mk()], dep);
check(await call(rank, iR, "review", [P(80), DL, await revSig(p3.u, 80, 3)], p3.u, true) === "NoToken", "Agent ID 不在手上不能补鉴");
await call(mockId, iM, "set", [p3.id, p3.u], dep);
await call(rank, iR, "review", [P(80), DL, await revSig(p3.u, 80, 3)], p3.u);
check((await v("card", [p3.id]))[0].score === 90n && (await v("tierOf", [p3.u]))[0] === 0n, "第 3 版再补鉴一次到至臻");

check(c3.gender === 1n && c3.style === 2n, "补鉴不改性别和风格");
// 八种组合都能铸、都读得回
for (let g = 0; g < 2; g++) for (let st = 0; st < 4; st++) {
  const u = mk(), id = newId(); await call(mockId, iM, "set", [id, u], dep);
  await call(rank, iR, "mint", [id, P(30), g, st, DL, await mintSig(u, id, 30, DL, signer, g, st)], u);
  const c = await v("choiceOf", [id]); check(c[0] === BigInt(g) && c[1] === BigInt(st), `组合 ${g}/${st}`);
}

// 荣誉：铸满 100 张，第一批最高分得百里挑一
check((await v("honor", [p1.id]))[0] === 0n, "批次没满没有荣誉");
const rawP1 = (await v("card", [p1.id]))[0].score;
while ((await v("totalMinted"))[0] < 100n) await player(30);
check((await v("honor", [p1.id]))[0] === 1n && (await v("honorOf", [p1.u]))[0] === 1n, "铸满 100 张后第一名得百里挑一");
check((await v("scoreOf", [p1.u]))[0] === (rawP1 > 95n ? rawP1 : 95n) && (await v("card", [p1.id]))[0].score === rawP1, "百里挑一总分升到 9.5 起，卡里的原分不动");
check((await v("tierOf", [p1.u]))[0] === 0n && (await v("card", [p1.id]))[0].tier === (await v("tierOfScore", [rawP1]))[0], "荣誉后档位跟着总分升到至臻，卡里原档不变");
check((await v("scoreFloor", [0]))[0] === 0n && (await v("scoreFloor", [2]))[0] === 98n && (await v("scoreFloor", [3]))[0] === 100n, "三档分数下限");
await call(mockId, iM, "set", [p1.id, mk()], dep);
check((await v("honorOf", [p1.u]))[0] === 0n, "Agent ID 不在手上荣誉也读不到");
const p101 = await player(50);
check((await v("card", [p101.id]))[0].bonus === 8n, "第 101 位早鸟分 0.8");

// owner
check(await call(rank, iR, "setSigner", [mk()], p4.u, true) === "NotOwner", "只有 owner 能换签名地址");
check(await call(rank, iR, "setBaseURI", ["x/"], p4.u, true) === "NotOwner", "只有 owner 能改元数据地址");
check(await call(rank, iR, "transferOwnership", [p4.u], p4.u, true) === "NotOwner", "只有 owner 能转让");
const ns = ethers.Wallet.createRandom();
await call(rank, iR, "setSigner", [ns.address], dep);
const q = mk(), qid = newId(); await call(mockId, iM, "set", [qid, q], dep);
check(await call(rank, iR, "mint", [qid, P(50), 1, 2, DL, await mintSig(q, qid, 50)], q, true) === "BadSignature", "换签名地址后旧签名作废");
await call(rank, iR, "mint", [qid, P(50), 1, 2, DL, await mintSig(q, qid, 50, DL, ns)], q);
check((await v("hasCard", [q]))[0] === true, "新签名地址能铸");
check(!iR.fragments.some((f) => f.type === "function" && /grow/i.test(f.name)), "合约里没有养成分");

check(await call(rank, iR, "freezeBaseURI", [], mk(), true) === "NotOwner", "别人不能锁卡图地址");
{ const ow = (await v("owner"))[0], before = (await v("baseURI"))[0]; await call(rank, iR, "freezeBaseURI", [], ow);
  check((await v("baseURIFrozen"))[0] === true && await call(rank, iR, "setBaseURI", ["x"], ow, true) === "Frozen" && await call(rank, iR, "freezeBaseURI", [], ow, true) === "Frozen" && (await v("baseURI"))[0] === before, "锁上以后 owner 也改不了"); }
console.log(`通过 ${ok}，失败 ${bad}`);
console.log('走总入口', hubGo, '次'); process.exit(bad ? 1 : 0);
