// 总入口：Agent ID 准入、模块登记、防冒充、报错透传、BNB 不留存、计数、重入、owner 权限
import { EVM } from "@ethereumjs/evm"; import { Block } from "@ethereumjs/block"; import { Common } from "@ethereumjs/common";
import { Address, Account, hexToBytes, bytesToHex } from "@ethereumjs/util"; import { ethers } from "ethers"; import fs from "fs"; import { createRequire } from "module";
let rn = 1; const P = (b) => { b = Number(b); const o = [0, 0, 0, 0]; [20, 20, 20, 30].forEach((m, i) => { o[i] = Math.min(m, b); b -= o[i]; }); o[3] += b; return o; };   // 把总基础分拆成四项
const solc = createRequire(import.meta.url)("solc");
const J = (n) => JSON.parse(fs.readFileSync(`build/${n}.json`));
const HUB = J("AgentRankHub"), RANK = J("AgentRankCard"), MB = JSON.parse(fs.readFileSync("build/MockBal.json")), MO = JSON.parse(fs.readFileSync("build/Mock.json"));
const src = `pragma solidity 0.8.24;
interface G { function go(address,bytes calldata) external payable returns(bytes memory); }
contract Evil { G h; address self; uint public n; constructor(address x){h=G(x);}
 function again(address m, bytes calldata d) external { n++; h.go(m,d); }
 bool public yes; function setYes(bool b) external { yes=b; }
 function acceptsHub(address x) external view returns(bytes4){ return yes && x==address(h) ? this.acceptsHub.selector : bytes4(0); }
 function keep() external payable { n=msg.value; }
 function relay(address c, bytes calldata d, address v) external { (bool ok,)=c.call(abi.encodePacked(d,v)); require(ok,"x"); } }`;
const ev = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { a: { content: src } }, settings: { evmVersion: "paris", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } } }))).contracts.a.Evil;
const common = Common.custom({ chainId: 56 }), evm = await EVM.create({ common }), A = (h) => new Address(hexToBytes(h));
const blk = () => Block.fromBlockData({ header: { timestamp: 1_800_000_000n } }, { common });
const iH = new ethers.Interface(HUB.abi), iR = new ethers.Interface(RANK.abi), iB = new ethers.Interface(MB.abi), iO = new ethers.Interface(MO.abi), iE = new ethers.Interface(ev.abi), abi = new ethers.AbiCoder();
const raw = async (from, to, data, value = 0n) => { const r = await evm.runCall({ caller: A(from), to: to ? A(to) : undefined, data: hexToBytes(data), value, gasLimit: 9_000_000n, block: blk() }); let e = null; if (r.execResult.exceptionError) { e = "revert"; for (const i of [iH, iR]) try { const p = i.parseError(bytesToHex(r.execResult.returnValue)); if (p) { e = p.name; break; } } catch {} } return { e, r, ret: bytesToHex(r.execResult.returnValue), gas: r.execResult.executionGasUsed }; };
const dep = async (b) => (await raw(own, null, b)).r.createdAddress.toString();
const solcOne = (c, n) => JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { a: { content: "pragma solidity 0.8.24; " + c } }, settings: { evmVersion: "paris", outputSelection: { "*": { "*": ["evm.bytecode.object"] } } } }))).contracts.a[n].evm.bytecode.object;
const dep2 = async (b) => !(await raw(own, null, b)).e;
let ok = 0, bad = 0; const chk = (c, m) => { c ? ok++ : (bad++, console.log("✗", m)); };
const [own, u, v, out] = [0, 1, 2, 3].map(() => ethers.Wallet.createRandom().address), signer = ethers.Wallet.createRandom();
for (const a of [own, u, v, out]) await evm.stateManager.putAccount(A(a), Account.fromAccountData({ balance: 10n ** 20n }));
const bal = await dep(MB.bytecode), ids = await dep(MO.bytecode), hub = await dep(HUB.bytecode + abi.encode(["address", "string"], [bal, "介绍"]).slice(2));
const card = await dep(RANK.bytecode + abi.encode(["address", "address", "string", "bytes32"], [ids, signer.address, "r/", ethers.id("rules1")]).slice(2)), evil = await dep("0x" + ev.evm.bytecode.object + abi.encode(["address"], [hub]).slice(2));
chk((await raw(u, card, iR.encodeFunctionData("setHub", [hub]))).e, "别人不能接总入口");
chk((await raw(own, card, iR.encodeFunctionData("setHub", [u]))).e, "不能接成钱包地址");
chk(!(await raw(own, card, iR.encodeFunctionData("setHub", [hub]))).e, "owner 接上总入口");
chk((await raw(own, card, iR.encodeFunctionData("setHub", [evil]))).e, "接上后不能再换");
const go = (from, m, d, val) => raw(from, hub, iH.encodeFunctionData("go", [m, d]), val), view = async (f, a = []) => iH.decodeFunctionResult(f, (await raw(own, hub, iH.encodeFunctionData(f, a))).ret)[0];
for (const a of [u, v]) await raw(own, bal, iB.encodeFunctionData("set", [a, 1])); await raw(own, ids, iO.encodeFunctionData("set", [11, u])); await raw(own, ids, iO.encodeFunctionData("set", [12, v]));
const sig = async (to, id, base = 80) => { const s = await signer.signTypedData({ name: "AgentRank", version: "1", chainId: 56, verifyingContract: card }, { Mint: [["address", "to"], ["uint256", "agentTokenId"], ["uint8[4]", "parts"], ["uint8", "gender"], ["uint8", "style"], ["bytes32", "rulesHash"], ["uint64", "deadline"]].map(([type, name]) => ({ type, name })) }, { to, agentTokenId: id, parts: P(base), gender: 0, style: 2, rulesHash: ethers.id("rules1"), deadline: 1800003600n }); return iR.encodeFunctionData("mint", [id, P(base), 0, 2, 1800003600n, s]); };
const du = await sig(u, 11), dv = await sig(v, 12);
chk((await go(u, card, du)).e === "NotModule", "没登记的模块进不来");
chk((await raw(u, hub, iH.encodeFunctionData("setModule", [ethers.encodeBytes32String("card"), card, "i"]))).e === "NotOwner", "别人不能登记模块");
chk((await raw(own, hub, iH.encodeFunctionData("setModule", [ethers.encodeBytes32String("x"), hub, "i"]))).e === "NotContract", "不能把自己登记成模块");
chk((await raw(own, hub, iH.encodeFunctionData("setModule", [ethers.encodeBytes32String("x"), out, "i"]))).e === "NotContract", "不能登记普通钱包");
for (const [k, m] of [["card", card], ["evil", evil]]) await raw(own, hub, iH.encodeFunctionData("setModule", [ethers.encodeBytes32String(k), m, "i"]));
chk((await go(out, card, du)).e === "NoAgentID", "没有 Agent ID 不能用");
chk((await go(u, card, "0x1234")).e === "BadData", "数据太短被拒");
chk((await go(v, card, du)).e === "NotAgentHolder", "拿别人的签名被拒，报错原样透传");
chk((await go(own, card, du)).e === "NoAgentID", "owner 没有 Agent ID 也不能用");
chk((await raw(own, card, du + u.slice(2))).e === "NotAgentHolder", "owner 直接调模块、末尾塞别人地址，冒充不了");
chk((await raw(v, card, du + u.slice(2))).e === "NotAgentHolder", "别人直接调模块、末尾塞地址，冒充不了");
chk((await go(v, card, du + u.slice(2))).e === "NotAgentHolder", "走总入口、数据末尾再塞别人地址，冒充不了");
chk((await go(v, evil, iE.encodeFunctionData("relay", [card, du, u]))).e, "恶意模块转调人物卡，冒充不了");
chk((await go(v, evil, iE.encodeFunctionData("again", [card, du]))).e, "模块里再调总入口被拒");
chk((await view("uses")) === 0n && (await view("users")) === 0n, "失败的操作不计数");
const g = await go(u, card, du); chk(!g.e, "走总入口铸卡成功 " + g.e); console.log("铸卡走总入口 gas", g.gas, "直接", (await raw(v, card, dv)).gas);
const ow = async (id) => iR.decodeFunctionResult("ownerOf", (await raw(own, card, iR.encodeFunctionData("ownerOf", [id]))).ret)[0];
chk((await ow(11)) === u && (await ow(12)) === v, "卡归真正的用户；直接铸也行");
chk(iR.decodeFunctionResult("mint", iH.decodeFunctionResult("go", g.ret)[0])[0] === 11n, "返回值透传");
chk((await go(u, card, du)).e === "AlreadyMinted", "不能铸第二张");
chk((await view("uses")) === 1n && (await view("users")) === 1n && (await view("useOf", [u])) === 1n, "计数对");
chk(!(await go(u, evil, iE.encodeFunctionData("keep"), 777n)).e, "带 BNB"); chk(((await evm.stateManager.getAccount(A(hub)))?.balance ?? 0n) === 0n && (await evm.stateManager.getAccount(A(evil))).balance === 777n, "BNB 全给模块，总入口不留");
chk((await view("users")) === 1n && (await view("uses")) === 2n, "同一人只算一个用户");
chk((await go(v, card, iR.encodeFunctionData("setSigner", [v]))).e === "NotOwner" && (await go(own, card, iR.encodeFunctionData("setSigner", [v]))).e, "管理员操作走总入口也不行");
await raw(own, bal, iB.encodeFunctionData("set", [own, 1])); chk((await go(own, card, iR.encodeFunctionData("setSigner", [v]))).e === "NotOwner", "有 Agent ID 的 owner 走总入口改签名也不行（只能直接调）");
await raw(own, hub, iH.encodeFunctionData("setModule", [ethers.encodeBytes32String("card"), ethers.ZeroAddress, "i"])); chk((await go(u, card, du)).e === "NotModule", "停用后进不来");
chk((await raw(u, hub, "0x", 1n)).e, "直接转 BNB 给总入口被退回");
chk((await raw(u, hub, iH.encodeFunctionData("transferOwnership", [u]))).e === "NotOwner", "不能抢 owner");

// ---- 查询、通讯录、接入出口 ----
const N = ethers.encodeBytes32String, full = async (f, a) => iH.decodeFunctionResult(f, (await raw(own, hub, iH.encodeFunctionData(f, a))).ret), tx = (from, f, a) => raw(from, hub, iH.encodeFunctionData(f, a));
const SEL = du.slice(0, 10);
let d = await full("didOf", [u, N("card"), SEL]); chk(d[0] === 1n && d[1] === 1800000000n, "查到做过铸卡 1 次和时间");
chk((await full("didOf", [v, N("card"), SEL]))[0] === 0n, "直接调用的不记");
chk((await full("didOf", [u, N("evil"), SEL]))[0] === 0n, "不同玩法分开记");
let p = (await full("profileOf", [u]))[0]; chk(p.agent && !p.card && p.tier === 255n, "人物卡停用时不报错，卡按没有返回");
await tx(own, "setModule", [N("card"), card, "i"]);
p = (await full("profileOf", [u]))[0]; chk(p.agent && p.card && p.cardId === 11n && p.score === 90n && p.tier === 0n && p.uses === 2n && p.extUses === 0n, "一次查全：Agent ID、卡、分数、档位、次数 " + p);
p = (await full("profileOf", [out]))[0]; chk(!p.agent && !p.card && p.score === 0n && p.tier === 255n, "没卡的人全是空");
await raw(own, ids, iO.encodeFunctionData("set", [11, out])); p = (await full("profileOf", [u]))[0]; chk(!p.card && p.score === 0n, "Agent ID 没了，卡失效"); await raw(own, ids, iO.encodeFunctionData("set", [11, u]));
chk((await view("moduleOf", [N("card")])).toLowerCase() === card && (await view("nameOf", [card])) === N("card"), "通讯录双向查");
let ms = await full("modules", []); chk(ms[0].length === 2 && ms[1][0].toLowerCase() === card, "列出全部玩法，重复登记不重复列");
chk((await tx(own, "setModule", [N("card2"), card, "i"])).e === "BadName", "一个合约不能两个名字");
chk((await tx(own, "setModule", [ethers.ZeroHash, card, "i"])).e === "BadName" && (await tx(own, "setModule", [ethers.zeroPadValue(out, 32), card, "i"])).e === "BadName", "空名字和像地址的名字不行");
const card2 = await dep(RANK.bytecode + abi.encode(["address", "address", "string", "bytes32"], [ids, signer.address, "r/", ethers.id("rules1")]).slice(2));
await raw(own, card2, iR.encodeFunctionData("setHub", [hub]));
await tx(own, "setModule", [N("card"), card2, "i"]); chk((await go(u, card, du)).e === "NotModule" && (await full("didOf", [u, N("card"), SEL]))[0] === 1n, "换新版后旧的进不来，做过的记录还在");
const ext = await dep("0x" + ev.evm.bytecode.object + abi.encode(["address"], [hub]).slice(2));
chk((await tx(own, "setExternal", [ext, true])).e === "NotRegistrar" && (await tx(u, "setExternal", [ext, true])).e === "NotRegistrar", "没开放：谁也登记不了外部项目，owner 也不行");
chk((await tx(u, "setRegistrar", [u])).e === "NotOwner", "别人不能设登记合约");
await tx(own, "setRegistrar", [out]);
chk((await tx(out, "setExternal", [ext, true])).e === "NotAccepting", "对方没写明愿意接，登记不了");
chk((await tx(out, "setExternal", [bal, true])).e === "NotAccepting", "普通合约登记不进来");
chk((await tx(out, "setExternal", [u, true])).e === "NotContract" && (await tx(out, "setExternal", [card2, true])).e === "BadName", "钱包、官方玩法不能登记成外部");
await raw(own, ext, iE.encodeFunctionData("setYes", [true])); chk(!(await tx(out, "setExternal", [ext, true])).e && (await view("isExternal", [ext])) && !(await view("isExternal", [card2])), "愿意接的登记成功，标成外部");
chk((await tx(own, "setModule", [N("x"), ext, "i"])).e === "BadName", "外部项目不能悄悄变官方");
const b0 = [await view("users"), await view("uses")]; chk(!(await go(v, ext, iE.encodeFunctionData("keep"), 5n)).e, "走外部项目");
chk((await view("users")) === b0[0] && (await view("uses")) === b0[1] && (await view("extUses")) === 1n && (await full("useOf", [v]))[1] === 1n, "外部单独计数，不混进官方");
chk((await full("didOf", [v, ethers.zeroPadValue(ext, 32), iE.getFunction("keep").selector]))[0] === 1n, "外部做过什么也能查");
chk((await go(v, ext, iE.encodeFunctionData("relay", [card2, du, u]))).e, "外部合约冒充不了用户");
chk((await tx(u, "stopExternal", [ext])).e === "NotOwner" && (await tx(own, "stopExternal", [card2])).e === "NotModule", "停外部只有 owner，停不了官方");
await tx(own, "stopExternal", [ext]); chk((await go(v, ext, iE.encodeFunctionData("keep"))).e === "NotModule", "停掉后进不来");
const g2 = await go(v, evil, iE.encodeFunctionData("keep")), g3 = await go(v, evil, iE.encodeFunctionData("keep")); console.log("同一动作 第一次 gas", g2.gas, "再做", g3.gas);

// ---- 第三版：介绍、两步换 owner、读坏卡不报错 ----
chk((await view("about", [])) === "介绍", "介绍能读");
chk((await tx(u, "setAbout", [[N("en")], ["坏"]])).e === "NotOwner", "别人改不了介绍"); await tx(own, "setAbout", [[N("en")], ["新介绍"]]); chk((await view("about", [])) === "新介绍", "owner 能更新介绍");
await tx(own, "setAbout", [[N("zh-CN"), N("ja")], ["中", "日"]]); chk((await view("aboutIn", [N("ja")])) === "日" && (await view("about")) === "新介绍" && (await view("languages")).length === 3, "多语言介绍");
chk((await tx(own, "setAbout", [[N("ko")], []])).e === "BadData" && (await tx(own, "setAbout", [[ethers.ZeroHash], ["x"]])).e === "BadName" && (await tx(u, "setIntro", [N("card"), [N("ja")], ["x"]])).e === "NotOwner" && (await tx(own, "setIntro", [N("nope"), [N("ja")], ["x"]])).e === "BadName", "介绍的错误输入被拒");
await tx(own, "setIntro", [N("card"), [N("ja")], ["カード"]]); chk((await view("introIn", [N("card"), N("ja")])) === "カード", "玩法多语言介绍");
chk(!(await dep2(HUB.bytecode + abi.encode(["address", "string"], [out, "x"]).slice(2))) && !(await dep2(RANK.bytecode + abi.encode(["address", "address", "string", "bytes32"], [ids, ethers.ZeroAddress, "r/", ethers.id("rules1")]).slice(2))) && !(await dep2(RANK.bytecode + abi.encode(["address", "address", "string", "bytes32"], [out, signer.address, "r/", ethers.id("rules1")]).slice(2))) && !(await dep2(RANK.bytecode + abi.encode(["address", "address", "string", "bytes32"], [ids, signer.address, "r/", ethers.ZeroHash]).slice(2))), "填错构造参数部署不了");
const cur = await view("moduleOf", [N("card")]); chk(!(await tx(own, "setModule", [N("card"), cur, "鉴定卡介绍"])).e && (await view("introOf", [N("card")])) === "鉴定卡介绍" && (await view("moduleOf", [N("card")])) === cur && (await view("nameOf", [cur])) === N("card"), "只改介绍，地址不变");
chk((await full("modules", []))[2].includes("鉴定卡介绍"), "通讯录带介绍");
await tx(own, "setModule", [N("card"), ids, "坏卡"]); p = (await full("profileOf", [u]))[0]; chk(p.agent && !p.card && p.tier === 255n, "卡合约写得不对也不报错");
await tx(own, "setModule", [N("card"), cur, ""]);
await tx(own, "transferOwnership", [v]); chk((await tx(v, "setAbout", [[N("en")], ["x"]])).e === "NotOwner", "没接受之前不是 owner"); chk((await tx(u, "acceptOwnership", [])).e === "NotOwner", "别人不能抢着接受"); chk(!(await tx(v, "acceptOwnership", [])).e && !(await tx(v, "setAbout", [[N("en")], ["y"]])).e && (await tx(own, "setAbout", [[N("en")], ["z"]])).e === "NotOwner", "接受后换人，旧 owner 失效");
// ---- 失效卡：ID 重新发给别人、换新 ID 都不会卡死 ----
const cv = async (f, a) => iR.decodeFunctionResult(f, (await raw(own, card, iR.encodeFunctionData(f, a))).ret);
await raw(own, ids, iO.encodeFunctionData("set", [12, out]));
chk((await cv("hasCard", [v]))[0] === false && (await cv("cardOf", [v]))[0] === 12n, "ID 到了别人手里，旧卡失效");
const rr = await raw(out, card, await sig(out, 12, 90)); chk(!rr.e && (await cv("ownerOf", [12]))[0] === out && (await cv("cardOf", [v]))[0] === 0n && (await cv("hasCard", [out]))[0] && (await cv("card", [12]))[0].base === 90n, "新持有人能铸，旧卡作废 " + rr.e);
chk((await raw(out, card, await sig(out, 12))).e === "AlreadyMinted", "还有效就不能再铸");
await raw(own, ids, iO.encodeFunctionData("set", [12, u]));
await raw(own, ids, iO.encodeFunctionData("set", [77, out]));
chk(!(await raw(out, card, await sig(out, 77))).e && (await cv("cardOf", [out]))[0] === 77n && (await raw(own, card, iR.encodeFunctionData("ownerOf", [12]))).e === "NoToken", "换了新 ID 能铸，失效的旧卡作废");
chk((await raw(u, card, await sig(u, 12))).e === "AlreadyMinted" && (await cv("cardOf", [u]))[0] === 11n, "手里有有效卡就不能铸第二张");
await raw(own, ids, iO.encodeFunctionData("set", [12, v])); chk((await raw(v, card, dv)).e === "AlreadyMinted" && (await raw(v, card, await sig(v, 12, 85))).e === "AlreadyMinted", "ID 又回到旧主人手里，旧签名、新签名都不能再铸");
chk((await raw(own, card, iR.encodeFunctionData("balanceOf", [ethers.ZeroAddress]))).e === "NoToken", "零地址查余额报错");
const bu = await raw(own, card, iR.encodeFunctionData("setBaseURI", ["z/"])); chk(bu.r.execResult.logs.some((l) => bytesToHex(l[1][0]) === iR.getEvent("BatchMetadataUpdate").topicHash), "换图片地址会通知市场刷新");
const eat = await dep("0x" + solcOne("contract Eat { fallback() external { while(true){} } }", "Eat"));
const hub2 = await dep(HUB.bytecode + abi.encode(["address", "string"], [bal, "x"]).slice(2));
await raw(own, hub2, iH.encodeFunctionData("setModule", [N("card"), eat, "i"]));
const pr = await raw(own, hub2, iH.encodeFunctionData("profileOf", [u])); chk(!pr.e && iH.decodeFunctionResult("profileOf", pr.ret)[0].agent && pr.gas < 600000n, "卡合约死循环也能读基础资料，gas " + pr.gas);
console.log(`通过 ${ok}，失败 ${bad}`); process.exit(bad ? 1 : 0);
