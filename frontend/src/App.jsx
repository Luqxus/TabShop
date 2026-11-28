import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatEther, isAddress } from "viem";
import { toast } from "sonner";
import { ExternalLink, Settings, ShoppingCart, Store } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import {
  abi, addressUrl, chain, errMsg, publicClient, readVoucherLink, symbol, txUrl, walletClient,
} from "./chain.js";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTab } from "@/lib/hooks";
import { cn, fmt, load, save, short } from "@/lib/utils";
import { activeKey, tabsKey } from "@/lib/vouchers";
import AccountMenu from "./shop/AccountMenu.jsx";
import Catalog from "./shop/Catalog.jsx";
import Landing from "./shop/Landing.jsx";
import Cart, { useTabBudget } from "./shop/Cart.jsx";
import Orders from "./shop/Orders.jsx";
import Suppliers from "./shop/Suppliers.jsx";
import WalletPicker from "@/shop/WalletPicker";
import TabDialog from "./shop/TabDialog.jsx";
import { ContractInfo, Supplier, Trader, Watchtower } from "./Console.jsx";
import "./console.css";

/** True when the user declined a wallet prompt (EIP-1193 code 4001 or a "rejected" message). */
const isRejection = (e) =>
  e?.code === 4001 || e?.cause?.code === 4001 || /user (rejected|denied)|rejected the request/i.test(e?.shortMessage || e?.message || "");

/** True when the wallet failed without saying why (viem reports these as "unknown error"). */
const isSilentWalletFailure = (e) => /unknown (rpc )?error occurred/i.test(e?.shortMessage || e?.message || "");

/** A short, readable reason for an error toast. */
const friendly = (e) => {
  if (isSilentWalletFailure(e)) {
    return "Your wallet did not say why. Check that it is on Avalanche Fuji, has enough test AVAX, and that the request was not closed. Details are in the browser console.";
  }
  const msg = e?.cause?.details || e?.details || errMsg(e);
  return msg.length > 200 ? `${msg.slice(0, 197)}…` : msg;
};

const trimAvax = (wei) => `${Number(formatEther(wei)).toLocaleString(undefined, { maximumFractionDigits: 4 })} ${symbol}`;

const VIEWS = [
  ["home", "Home"],
  ["shop", "Shop"],
  ["orders", "Orders"],
  ["suppliers", "Suppliers"],
  ["console", "Console"],
];

export default function App() {
  // A voucher link (#v=...) opens the raw Supplier console pre-filled and points at the link's contract.
  const link = useMemo(() => readVoucherLink(), []);
  const [view, setView] = useState(link ? "console" : "home");
  const go = useCallback((v) => {
    setView(v);
    window.scrollTo({ top: 0 });
  }, []);
  const [account, setAccount] = useState(null);
  const [walletPickerOpen, setWalletPickerOpen] = useState(false);
  const [contract, setContract] = useState(
    () => (link && isAddress(link.contract) ? link.contract : import.meta.env.VITE_CONTRACT || load("tp.contract", "")),
  );
  const [wrongChain, setWrongChain] = useState(false);
  const [tick, setTick] = useState(0);
  const [cart, setCart] = useState(() => load("tp.cart", []));
  const [cartOpen, setCartOpen] = useState(false);
  const [tabOpen, setTabOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTabId, setActiveTabIdState] = useState("");
  const lastTx = useRef(null); // hash of the most recent transaction in the running action
  const toastId = useRef(null); // the toast tracking the running action

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const validContract = isAddress(contract);

  useEffect(() => save("tp.contract", contract), [contract]);
  useEffect(() => save("tp.cart", cart), [cart]);

  // Restore the active tab for this wallet and contract.
  useEffect(() => {
    if (!account || !validContract) return setActiveTabIdState("");
    const stored = load(activeKey(contract, account), "");
    const tabs = load(tabsKey(contract, account), []);
    setActiveTabIdState(stored || (tabs.length ? String(tabs[tabs.length - 1]) : ""));
  }, [account, contract, validContract]);

  const setActiveTabId = useCallback(
    (id) => {
      setActiveTabIdState(id);
      if (account && validContract) save(activeKey(contract, account), id);
    },
    [account, contract, validContract],
  );

  async function switchNetwork() {
    const wc = walletClient();
    try {
      await wc.switchChain({ id: chain.id });
    } catch {
      await wc.addChain({ chain });
      await wc.switchChain({ id: chain.id });
    }
    setWrongChain(false);
  }

  async function connect() {
    // No injected wallet (typical on a phone browser): offer to open a wallet app instead.
    if (!window.ethereum) {
      setWalletPickerOpen(true);
      return;
    }
    try {
      const wc = walletClient();
      const [addr] = await wc.requestAddresses();
      await switchNetwork();
      setAccount(addr);
    } catch (e) {
      toast.error("Could not connect wallet", { description: friendly(e) });
    }
  }

  /** App-level log out. Also asks the wallet to revoke this site's access where it supports that. */
  async function logout() {
    try {
      await window.ethereum?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] });
    } catch {
      /* not every wallet supports revoking; the app session still ends below */
    }
    setAccount(null);
    setActiveTabIdState("");
    setCartOpen(false);
    setTabOpen(false);
    toast.success("Logged out");
  }

  useEffect(() => {
    if (!window.ethereum) return;
    const onAccounts = (a) => setAccount(a[0] || null);
    const onChain = (id) => setWrongChain(Number(id) !== chain.id);
    window.ethereum.on?.("accountsChanged", onAccounts);
    window.ethereum.on?.("chainChanged", onChain);
    return () => {
      window.ethereum.removeListener?.("accountsChanged", onAccounts);
      window.ethereum.removeListener?.("chainChanged", onChain);
    };
  }, []);

  /** A "view transaction" link for toast descriptions, or undefined when there is no explorer. */
  const txLink = (hash) =>
    hash && txUrl(hash) ? (
      <a className="inline-flex items-center gap-1 underline" href={txUrl(hash)} target="_blank" rel="noreferrer">
        View transaction <ExternalLink className="size-3" />
      </a>
    ) : undefined;

  /** Update the running action's pending toast (e.g. "Confirm in your wallet…"). */
  const progress = useCallback((text, hash) => {
    if (toastId.current != null) toast.loading(text, { id: toastId.current, description: txLink(hash) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Run an async action with a loading toast that becomes a success or error toast.
   * A rejected wallet prompt is shown as a neutral "cancelled" notice, not an error.
   */
  async function run(label, fn) {
    const id = toast.loading(`${label}…`);
    toastId.current = id;
    lastTx.current = null;
    try {
      const res = await fn();
      toast.success(res?.msg || `${label}: done`, { id, description: txLink(lastTx.current), duration: 7000 });
      refresh();
      return res;
    } catch (e) {
      if (isRejection(e)) toast.info(`${label} cancelled`, { id, description: "You declined the request in your wallet." });
      else {
        console.error(`[TabProof] ${label} failed`, e);
        toast.error(`${label} failed`, { id, description: friendly(e), duration: 9000 });
      }
    } finally {
      toastId.current = null;
    }
  }

  /** Simulate first (so reverts show the contract's error name), then send and wait. */
  async function tx(functionName, args, value) {
    const wc = walletClient();

    // 1. Right network? A wallet on another chain is the most common silent failure.
    if ((await wc.getChainId()) !== chain.id) {
      try {
        await switchNetwork();
      } catch {
        throw new Error(`Switch your wallet to ${chain.name} and try again.`);
      }
    }

    // 2. Enough funds for the value plus gas? Say so plainly instead of letting the wallet fail.
    const [balance, gasPrice] = await Promise.all([
      publicClient.getBalance({ address: account }),
      publicClient.getGasPrice(),
    ]);
    const need = (value ?? 0n) + gasPrice * 300_000n;
    if (balance < need) {
      throw new Error(
        `Not enough ${symbol}: this wallet has ${trimAvax(balance)} and needs about ${trimAvax(need)}.` +
          (chain.id === 43113 ? " Get free test AVAX from the Avalanche Builder Hub faucet." : ""),
      );
    }

    // 3. Simulate (so contract errors have names) and fix the gas limit ourselves, so the
    //    wallet does not have to estimate it (some wallets reject silently when they cannot).
    const { request } = await publicClient.simulateContract({
      address: contract, abi, functionName, args, value, account,
    });
    const gas = await publicClient.estimateContractGas({ address: contract, abi, functionName, args, value, account });
    progress("Confirm in your wallet…");
    // Also pass nonce and fees, taken from our own RPC. Otherwise the wallet fetches them from
    // its built-in (often rate-limited) public RPC and fails with "Unable to calculate nonce".
    const [nonce, fees] = await Promise.all([
      publicClient.getTransactionCount({ address: account, blockTag: "pending" }),
      publicClient.estimateFeesPerGas(),
    ]);
    const hash = await wc.writeContract({
      ...request, account, nonce, gas: (gas * 12n) / 10n,
      maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    });
    lastTx.current = hash;
    progress("Waiting for confirmation…", hash);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("Transaction reverted");
    return receipt;
  }

  const tab = useTab(validContract && activeTabId ? contract : null, activeTabId, tick);
  const ctx = { account, contract, validContract, run, tx, progress, tick, refresh, activeTabId, setActiveTabId, tab };
  const budget = useTabBudget({ contract, account, activeTabId, tab, tick });

  const cartCount = cart.reduce((n, l) => n + l.qty, 0);
  const addToCart = (id) => {
    setCart((c) => (c.some((l) => l.id === id) ? c.map((l) => (l.id === id ? { ...l, qty: l.qty + 1 } : l)) : [...c, { id, qty: 1 }]));
    setCartOpen(true);
  };

  const tabReady = tab && !tab.missing;

  return (
    <div className="min-h-screen">
      <Toaster />
      <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <button onClick={() => go("home")} className="flex cursor-pointer items-center gap-2 text-xl font-extrabold tracking-tight" aria-label="TabShop home">
            <Store className="size-5 text-brand" /> TabShop
          </button>

          <nav className="order-3 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto md:flex-1" aria-label="Primary">
            {VIEWS.map(([id, label]) => (
              <button
                key={id}
                onClick={() => go(id)}
                aria-current={view === id ? "page" : undefined}
                className={cn(
                  "cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  view === id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setTabOpen(true)} className="max-w-[14rem]">
              {tabReady ? (
                <>
                  <span className="truncate">Tab #{activeTabId} · {fmt(tab.bond)}</span>
                </>
              ) : (
                "Open a tab"
              )}
            </Button>
            <Button variant="outline" size="icon" className="relative" onClick={() => setCartOpen(true)} aria-label={`Cart, ${cartCount} items`}>
              <ShoppingCart />
              {cartCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-brand text-[11px] font-bold text-white">
                  {cartCount}
                </span>
              )}
            </Button>
            <AccountMenu account={account} onConnect={connect} onLogout={logout} />
          </div>
        </div>

        {wrongChain && (
          <div className="bg-destructive/10 px-4 py-2 text-center text-sm text-destructive">
            Your wallet is on the wrong network.{" "}
            <button className="cursor-pointer font-semibold underline" onClick={switchNetwork}>Switch to {chain.name}</button>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        {view === "home" && <Landing go={go} onOpenTab={() => setTabOpen(true)} onAdd={addToCart} cart={cart} />}
        {view === "shop" && <Catalog cart={cart} onAdd={addToCart} />}
        {view === "orders" && <Orders ctx={ctx} />}
        {view === "suppliers" && <Suppliers ctx={ctx} />}
        {view === "console" && (
          <div className="console">
            <div className="app">
              <section className="card">
                <label>
                  Contract address
                  <input value={contract} onChange={(e) => setContract(e.target.value.trim())} placeholder="0x…" spellCheck={false} />
                </label>
                {contract && !validContract && <p className="err">Not a valid address.</p>}
                {validContract && <ContractInfo contract={contract} tick={tick} />}
              </section>
              <Tabs defaultValue={link ? "supplier" : "trader"} className="mt-3">
                <TabsList>
                  <TabsTrigger value="trader">Trader</TabsTrigger>
                  <TabsTrigger value="supplier">Supplier</TabsTrigger>
                  <TabsTrigger value="watch">Watchtower</TabsTrigger>
                </TabsList>
                <TabsContent value="trader"><Trader {...ctx} /></TabsContent>
                <TabsContent value="supplier"><Supplier {...ctx} prefill={link?.text} /></TabsContent>
                <TabsContent value="watch"><Watchtower {...ctx} /></TabsContent>
              </Tabs>
            </div>
          </div>
        )}
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 pb-10 text-xs text-muted-foreground">
        <span>
          TabProof on {chain.name}
          {validContract && addressUrl(contract) && (
            <>
              {" · "}
              <a className="underline" href={addressUrl(contract)} target="_blank" rel="noreferrer">{short(contract)}</a>
            </>
          )}
          {" · Test tokens only"}
        </span>
        <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(true)}>
          <Settings /> Settings
        </Button>
      </footer>

      <Cart
        open={cartOpen}
        onOpenChange={setCartOpen}
        cart={cart}
        setCart={setCart}
        ctx={ctx}
        budget={budget}
        onNeedTab={() => {
          setCartOpen(false);
          account ? setTabOpen(true) : connect();
        }}
        onPaid={() => go("orders")}
      />
      <WalletPicker open={walletPickerOpen} onOpenChange={setWalletPickerOpen} />
      <TabDialog open={tabOpen} onOpenChange={setTabOpen} ctx={ctx} onConnect={connect} />

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
            <DialogDescription>The TabProof contract this shop talks to.</DialogDescription>
          </DialogHeader>
          <Input value={contract} onChange={(e) => setContract(e.target.value.trim())} placeholder="0x…" spellCheck={false} aria-label="Contract address" />
          {contract && !validContract && <p className="text-sm text-destructive">Not a valid address.</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
