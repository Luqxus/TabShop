// TabProof orchestrator. Run with pnpm:
//
//   pnpm run all        setup -> test -> deploy (if needed) -> demo -> frontend
//   pnpm run setup      install dependencies and build
//   pnpm run test       Foundry test suite
//   pnpm run deploy     deploy and save CONTRACT to .env
//   pnpm run demo       end-to-end demo against CONTRACT
//   pnpm run frontend   web app against CONTRACT
//
// Config is read from .env (gitignored); see .env.example. Use throwaway TEST keys only.
import { spawnSync, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";

const ROOT = dirname(fileURLToPath(import.meta.url));
process.chdir(ROOT);
process.env._ZO_DOCTOR = "0";

const ENV_FILE = join(ROOT, ".env");
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const cfg = {
  rpc: process.env.RPC_URL || "https://api.avax-test.network/ext/bc/C/rpc",
  chainId: Number(process.env.CHAIN_ID || 43113),
  window: process.env.CHALLENGE_WINDOW || "60",
  minBalance: BigInt(process.env.MIN_BALANCE_WEI || "150000000000000000"), // 0.15: two 0.05 bonds + gas
  traderKey: process.env.TRADER_KEY || "",
  relayerKey: process.env.RELAYER_KEY || "",
  contract: process.env.CONTRACT || "",
};

// ---------------------------------------------------------------- helpers
const bold = (t) => console.log(`\n\x1b[1m== ${t}\x1b[0m`);
const die = (m) => {
  console.error(`\x1b[31merror:\x1b[0m ${m}`);
  process.exit(1);
};
const isKey = (k) => /^0x[0-9a-fA-F]{64}$/.test(k);

/** Run a command with inherited output; exit on failure. */
function sh(cmd, args, { cwd = ROOT, env = {}, quiet = false } = {}) {
  const r = spawnSync(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: quiet ? "pipe" : "inherit", encoding: "utf8" });
  if (r.error?.code === "ENOENT") die(`${cmd} is not installed.`);
  if (r.status !== 0) {
    if (quiet) process.stderr.write((r.stderr || "") + (r.stdout || ""));
    die(`${cmd} ${args[0] ?? ""} failed (exit ${r.status}).`);
  }
  return (r.stdout || "").trim();
}

/** Run a command and capture stdout; the key is passed as an argument, never printed. */
const out = (cmd, args) => sh(cmd, args, { quiet: true });

/** Create or replace KEY=value in .env. */
function saveEnv(key, value) {
  let text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
  const re = new RegExp(`^${key}=.*$`, "m");
  text = re.test(text) ? text.replace(re, `${key}=${value}`) : text + (text && !text.endsWith("\n") ? "\n" : "") + `${key}=${value}\n`;
  writeFileSync(ENV_FILE, text);
}

/** Prompt without echoing the input. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

async function requireTraderKey() {
  if (!cfg.traderKey) cfg.traderKey = await askHidden("Trader private key (Fuji TEST account, input hidden): ");
  if (!isKey(cfg.traderKey)) die("That is not a 0x-prefixed 64-hex-character private key.");
}

function checkBalance() {
  const addr = out("cast", ["wallet", "address", "--private-key", cfg.traderKey]);
  const bal = BigInt(out("cast", ["balance", addr, "--rpc-url", cfg.rpc]));
  console.log(`Trader ${addr} has ${out("cast", ["from-wei", bal.toString()])} AVAX`);
  if (bal < cfg.minBalance) {
    console.warn(`warning: below ${out("cast", ["from-wei", cfg.minBalance.toString()])} AVAX; the demo may run out of funds.`);
    console.warn("         Get test AVAX from the Avalanche Builder Hub faucet.");
  }
}

const installIfNeeded = (dir) => {
  if (!existsSync(join(ROOT, dir, "node_modules"))) sh("pnpm", ["install", "--silent"], { cwd: join(ROOT, dir) });
};

// ------------------------------------------------------------------ steps
function setup() {
  bold("Setup");
  if (!existsSync("lib/forge-std") || !existsSync("lib/openzeppelin-contracts")) {
    die("lib/ is missing forge-std or openzeppelin-contracts. Run: forge install --no-git foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts@v5.4.0");
  }
  sh("forge", ["build"]);
  installIfNeeded("scripts");
  installIfNeeded("frontend");
  console.log("Setup complete.");
}

function runTests() {
  bold("Tests");
  sh("forge", ["test"]);
}

async function deploy() {
  bold(`Deploy to chain ${cfg.chainId}`);
  await requireTraderKey();
  checkBalance();
  sh(
    "forge",
    ["script", "script/Deploy.s.sol", "--rpc-url", cfg.rpc, "--private-key", cfg.traderKey, "--broadcast"],
    { env: { CHALLENGE_WINDOW: cfg.window }, quiet: true },
  );
  const run = JSON.parse(readFileSync(`broadcast/Deploy.s.sol/${cfg.chainId}/run-latest.json`, "utf8"));
  cfg.contract = out("cast", ["to-check-sum-address", run.transactions[0].contractAddress]);
  saveEnv("CONTRACT", cfg.contract);
  console.log(`Deployed TabProof at ${cfg.contract} (saved to .env)`);
  console.log(`challengeWindow: ${out("cast", ["call", cfg.contract, "challengeWindow()(uint64)", "--rpc-url", cfg.rpc])}s`);
}

async function ensureContract() {
  if (!cfg.contract) {
    console.log("No CONTRACT in .env, deploying a new one.");
    await deploy();
  }
}

async function demo() {
  bold("End-to-end demo");
  await requireTraderKey();
  await ensureContract();
  checkBalance();
  if (!cfg.relayerKey) {
    console.log("note: RELAYER_KEY not set, reusing the trader key (the reporter bounty returns to the trader).");
    cfg.relayerKey = cfg.traderKey;
  }
  if (!isKey(cfg.relayerKey)) die("RELAYER_KEY is not a valid private key.");
  sh("node", ["demo.js"], {
    cwd: join(ROOT, "scripts"),
    env: {
      RPC_URL: cfg.rpc,
      CHAIN_ID: String(cfg.chainId),
      CONTRACT: cfg.contract,
      TRADER_KEY: cfg.traderKey,
      RELAYER_KEY: cfg.relayerKey,
    },
  });
}

/** Start the web app; resolves to a promise that settles when it exits. */
async function startFrontend() {
  await ensureContract();
  installIfNeeded("frontend");
  console.log(`Frontend: http://localhost:5173 (contract ${cfg.contract}). Connect your wallet on Fuji. Ctrl+C to stop.`);
  const child = spawn("pnpm", ["run", "dev"], {
    cwd: join(ROOT, "frontend"),
    stdio: "inherit",
    env: { ...process.env, VITE_CONTRACT: cfg.contract },
  });
  const stop = () => child.kill("SIGINT");
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  return new Promise((resolve) => child.on("exit", resolve));
}

async function frontend() {
  bold("Frontend");
  await startFrontend();
}

// ------------------------------------------------------------------- main
const commands = {
  setup: async () => setup(),
  test: async () => (setup(), runTests()),
  deploy: async () => (setup(), deploy()),
  demo: async () => (setup(), demo()),
  frontend: async () => (setup(), frontend()),
  all: async () => {
    setup();
    runTests();
    await ensureContract();
    // Frontend comes up first and stays running while the script demo works through its steps.
    bold("Frontend (running in the background)");
    const web = startFrontend();
    await demo();
    console.log("\nDemo finished. The frontend is still running; press Ctrl+C to stop.");
    await web;
  },
};

const name = process.argv[2] || "all";
if (!commands[name]) die(`unknown command '${name}'. Use one of: ${Object.keys(commands).join(", ")}`);
await commands[name]();
