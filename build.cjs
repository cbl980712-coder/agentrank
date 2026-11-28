const solc = require("solc"), fs = require("fs");
fs.mkdirSync("build", { recursive: true });
for (const [f, n, o] of [["contracts/AgentRankCard.sol", "AgentRankCard"], ["contracts/AgentRankHub.sol", "AgentRankHub"], ["test/Mock.sol", "MockAgentID", "Mock"], ["test/MockBal.sol", "MockAgentBal", "MockBal"], ["test/MockAll.sol", "MockAllAgent", "MockAll"]]) {
  const r = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { [f.split("/").pop()]: { content: fs.readFileSync(f, "utf8") } }, settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "paris", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } } })));
  const c = r.contracts[f.split("/").pop()][n];
  fs.writeFileSync(`build/${o || n}.json`, JSON.stringify({ abi: c.abi, bytecode: "0x" + c.evm.bytecode.object }));
}
