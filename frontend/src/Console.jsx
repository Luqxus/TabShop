import React, { useEffect, useMemo, useState } from "react";
import { decodeEventLog, formatEther, isAddress, parseEther } from "viem";
import { useTab } from "./lib/hooks.js";
import {
  abi, addressUrl, chain, domain, errMsg, parseBundle, publicClient, STATUS, symbol, voucherLink, voucherToJson,
  voucherTypes, walletClient,
} from "./chain.js";

const fmt = (w) => `${Number(formatEther(w)).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${symbol}`;
const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: app still works for this session */
  }
}

export function ContractInfo({ contract, tick }) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    (async () => {
      try {
        const [w, n] = await Promise.all([
          publicClient.readContract({ address: contract, abi, functionName: "challengeWindow" }),
          publicClient.readContract({ address: contract, abi, functionName: "nextTabId" }),
        ]);
        setInfo({ window: Number(w), tabs: Number(n) - 1 });
      } catch {
        setInfo(null);
      }
    })();
  }, [contract, tick]);
  if (!info) return <p className="err">No TabProof contract found at this address on {chain.name}.</p>;
  return (
    <p className="muted">
      Challenge window {info.window}s · {info.tabs} tab{info.tabs === 1 ? "" : "s"} opened
      {addressUrl(contract) && <> · <a href={addressUrl(contract)} target="_blank" rel="noreferrer">view on explorer</a></>}
    </p>
  );
}

/* ------------------------------------------------------------------ tab view */

export function TabCard({ tab, tabId }) {
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  if (!tab) return null;
  if (tab.missing) return <p className="err">Tab {tabId} does not exist.</p>;
  const waiting = (tab.status === 2 || tab.status === 4) && tab.closeAt > now;
  return (
    <div className={`tabcard s${tab.status}`}>
      <div>
        <strong>Tab #{tabId}</strong> <span className="badge">{STATUS[tab.status]}</span>
      </div>
      <div className="big">{fmt(tab.bond)}</div>
      <div className="muted">
        bond remaining · trader {short(tab.trader)}
        {waiting && ` · window ends in ${tab.closeAt - now}s`}
        {(tab.status === 2 || tab.status === 4) && !waiting && " · window over"}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- trader */

export function Trader({ account, contract, validContract, run, tx, tick }) {
  const storeKey = `tp.tabs.${contract}.${account}`;
  const [myTabs, setMyTabs] = useState([]);
  const [tabId, setTabId] = useState("");
  const [bond, setBond] = useState("0.05");
  const [topUp, setTopUp] = useState("0.01");
  const [vouchers, setVouchers] = useState({}); // tabId -> [{voucher, signature}]
  const [supplier, setSupplier] = useState("");
  const [amount, setAmount] = useState("0.004");
  const [lastBundle, setLastBundle] = useState(null);

  useEffect(() => {
    const t = load(storeKey, []);
    setMyTabs(t);
    setTabId(t.length ? String(t[t.length - 1]) : "");
    setVouchers(load(`tp.vouchers.${contract}.${account}`, {}));
  }, [storeKey, contract, account]);

  const tab = useTab(validContract ? contract : null, tabId, tick);
  const mine = tab && !tab.missing && account && tab.trader.toLowerCase() === account.toLowerCase();
  const history = vouchers[tabId] || [];

  // Per-supplier running state, from vouchers this browser signed.
  const lanes = useMemo(() => {
    const m = {};
    for (const { voucher } of history) {
      const k = voucher.supplier.toLowerCase();
      const n = BigInt(voucher.number);
      if (!m[k] || n > m[k].number) m[k] = { supplier: voucher.supplier, number: n, cumulative: BigInt(voucher.cumulativeAmount) };
    }
    return m;
  }, [history]);
  const committed = Object.values(lanes).reduce((s, l) => s + l.cumulative, 0n);

  function remember(next) {
    setVouchers(next);
    save(`tp.vouchers.${contract}.${account}`, next);
  }

  async function sign(v) {
    const signature = await walletClient().signTypedData({
      account, domain: domain(contract), types: voucherTypes, primaryType: "Voucher", message: v,
    });
    return { voucher: voucherToJson(v), signature };
  }

  const openTab = () =>
    run("Open tab", async () => {
      const receipt = await tx("openTab", [], parseEther(bond));
      for (const log of receipt.logs) {
        try {
          const ev = decodeEventLog({ abi, data: log.data, topics: log.topics });
          if (ev.eventName === "TabOpened") {
            const id = Number(ev.args.tabId);
            const next = [...myTabs, id];
            setMyTabs(next);
            save(storeKey, next);
            setTabId(String(id));
            return { msg: `Tab #${id} opened with a ${bond} ${symbol} bond` };
          }
        } catch {
          /* not our event */
        }
      }
    });

  const pay = () =>
    run("Sign voucher", async () => {
      if (!isAddress(supplier)) throw new Error("Enter a valid supplier address.");
      const prev = lanes[supplier.toLowerCase()];
      const delta = parseEther(amount);
      if (delta <= 0n) throw new Error("Amount must be positive.");
      const v = {
        tabId: BigInt(tabId),
        supplier,
        number: (prev?.number ?? 0n) + 1n,
        cumulativeAmount: (prev?.cumulative ?? 0n) + delta,
      };
      const bundle = await sign(v);
      remember({ ...vouchers, [tabId]: [...history, bundle] });
      setLastBundle(bundle);
      return { msg: `Signed voucher #${v.number} off-chain (no gas). Send it to the supplier.` };
    });

  // Demo only: an honest wallet never does this.
  const cheat = (b) =>
    run("Sign conflicting voucher", async () => {
      const v = { ...b.voucher };
      const twin = await sign({
        tabId: BigInt(v.tabId),
        supplier: v.supplier,
        number: BigInt(v.number),
        cumulativeAmount: BigInt(v.cumulativeAmount) + parseEther("0.001"),
      });
      setLastBundle(twin);
      return { msg: "Signed a second voucher with the SAME number. Anyone holding both can slash this tab." };
    });

  if (!validContract) return <p className="hint">Enter the contract address above.</p>;

  return (
    <>
      <section className="card">
        <h2>1. Open a tab</h2>
        <p className="muted">Lock a bond once. Everything after this is free, off-chain signing.</p>
        <div className="row">
          <input value={bond} onChange={(e) => setBond(e.target.value)} inputMode="decimal" />
          <span className="unit">{symbol}</span>
          <button disabled={!account} onClick={openTab}>Open tab</button>
        </div>
      </section>

      <section className="card">
        <h2>2. Manage a tab</h2>
        <div className="row">
          <select value={tabId} onChange={(e) => setTabId(e.target.value)}>
            <option value="">Select a tab…</option>
            {myTabs.map((t) => <option key={t} value={t}>Tab #{t}</option>)}
          </select>
          <input
            className="narrow" placeholder="or id" value={tabId}
            onChange={(e) => setTabId(e.target.value.replace(/\D/g, ""))}
          />
        </div>
        <TabCard tab={tab} tabId={tabId} />
        {mine && tab.status === 1 && (
          <div className="row">
            <input value={topUp} onChange={(e) => setTopUp(e.target.value)} inputMode="decimal" />
            <span className="unit">{symbol}</span>
            <button className="ghost" onClick={() => run("Top up", async () => { await tx("topUp", [BigInt(tabId)], parseEther(topUp)); })}>Top up</button>
            <button className="ghost" onClick={() => run("Start close", async () => { await tx("startClose", [BigInt(tabId)]); })}>Start close</button>
          </div>
        )}
        {tab && !tab.missing && tab.status === 2 && (
          <button className="ghost" onClick={() => run("Finalize close", async () => { await tx("finalizeClose", [BigInt(tabId)]); return { msg: "Unspent bond refunded to the trader." }; })}>
            Finalize close &amp; refund
          </button>
        )}
        {tab && !tab.missing && !mine && <p className="hint">This tab belongs to another wallet; you can view it but not sign for it.</p>}
      </section>

      {mine && tab.status === 1 && (
        <section className="card">
          <h2>3. Pay a supplier (off-chain)</h2>
          <p className="muted">
            Signs a voucher with the next number and a running total. No transaction, no gas.
          </p>
          <label>Supplier address<input value={supplier} onChange={(e) => setSupplier(e.target.value.trim())} placeholder="0x…" spellCheck={false} /></label>
          <div className="row">
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
            <span className="unit">{symbol} to add</span>
            <button onClick={pay}>Sign voucher</button>
          </div>
          {committed > tab.bond && (
            <p className="err">Committed {fmt(committed)} exceeds the bond {fmt(tab.bond)}. Later redeemers may be paid only partially.</p>
          )}
          {lastBundle && <Bundle bundle={lastBundle} contract={contract} />}
        </section>
      )}

      {mine && history.length > 0 && (
        <section className="card">
          <h2>Vouchers signed in this browser</h2>
          <table>
            <thead><tr><th>Supplier</th><th>#</th><th>Running total</th><th /></tr></thead>
            <tbody>
              {history.map((b, i) => (
                <tr key={i}>
                  <td>{short(b.voucher.supplier)}</td>
                  <td>{b.voucher.number}</td>
                  <td>{fmt(BigInt(b.voucher.cumulativeAmount))}</td>
                  <td className="actions">
                    <button className="link" onClick={() => setLastBundle(b)}>show</button>
                    <button className="link danger" title="Demo: sign a second voucher with the same number" onClick={() => cheat(b)}>cheat (demo)</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

function Bundle({ bundle, contract }) {
  const text = JSON.stringify(bundle, null, 2);
  const [copied, setCopied] = useState("");
  async function copy(what, value) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      /* clipboard blocked: user can select the text instead */
    }
  }
  return (
    <div className="bundle">
      <textarea readOnly value={text} rows={9} onFocus={(e) => e.target.select()} />
      <div className="row">
        <button onClick={() => copy("link", voucherLink(contract, bundle))}>
          {copied === "link" ? "Link copied" : "Copy supplier link"}
        </button>
        <button className="ghost" onClick={() => copy("json", text)}>
          {copied === "json" ? "Copied" : "Copy JSON"}
        </button>
      </div>
      <p className="muted">The supplier link opens the Supplier panel with this voucher filled in.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ supplier */

export function Supplier({ account, contract, validContract, run, tx, tick, prefill }) {
  const [text, setText] = useState(prefill || "");
  const [lane, setLane] = useState(null);

  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    try {
      return { ok: parseBundle(text) };
    } catch (e) {
      return { err: errMsg(e) };
    }
  }, [text]);

  const v = parsed?.ok?.voucher;
  const tab = useTab(validContract && v ? contract : null, v ? v.tabId.toString() : "", tick);

  useEffect(() => {
    if (!v || !validContract) return setLane(null);
    publicClient
      .readContract({ address: contract, abi, functionName: "lanes", args: [v.tabId, v.supplier] })
      .then(([lastNumber, paid]) => setLane({ lastNumber, paid }))
      .catch(() => setLane(null));
  }, [contract, validContract, v, tick]);

  if (!validContract) return <p className="hint">Enter the contract address above.</p>;

  const payable = v && lane ? (v.cumulativeAmount > lane.paid ? v.cumulativeAmount - lane.paid : 0n) : null;
  const stale = v && lane && v.number < lane.lastNumber;

  return (
    <section className="card">
      <h2>Redeem a voucher</h2>
      <p className="muted">
        Paste a voucher from a trader. Funds go to the supplier named in the voucher, whoever submits it.
      </p>
      <textarea
        rows={8} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
        placeholder={'{ "voucher": { "tabId": "1", ... }, "signature": "0x..." }'}
      />
      {parsed?.err && <p className="err">{parsed.err}</p>}
      {v && (
        <div className="summary">
          <div>Pays <strong>{short(v.supplier)}</strong></div>
          <div>Tab #{v.tabId.toString()} · voucher #{v.number.toString()} · running total {fmt(v.cumulativeAmount)}</div>
          {tab && !tab.missing && <div>Tab bond remaining: {fmt(tab.bond)} ({STATUS[tab.status]})</div>}
          {lane && <div>Already paid on this lane: {fmt(lane.paid)} · last redeemed #{lane.lastNumber.toString()}</div>}
          {stale && <div className="err">A newer voucher was already redeemed; this one will be rejected.</div>}
          {payable === 0n && !stale && <div>Nothing left to redeem on this voucher.</div>}
          {payable > 0n && !stale && <div>Redeeming pays up to <strong>{fmt(payable)}</strong> (capped at the remaining bond).</div>}
        </div>
      )}
      <button
        disabled={!account || !v}
        onClick={() =>
          run("Redeem", async () => {
            await tx("redeem", [v, parsed.ok.signature]);
            return { msg: "Redeemed. Funds sent to the supplier." };
          })
        }
      >
        Redeem voucher
      </button>
    </section>
  );
}

/* ---------------------------------------------------------------- watchtower */

export function Watchtower({ account, contract, validContract, run, tx, tick }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [poolTab, setPoolTab] = useState("");

  const pa = useMemo(() => { try { return a.trim() ? parseBundle(a) : null; } catch (e) { return { err: errMsg(e) }; } }, [a]);
  const pb = useMemo(() => { try { return b.trim() ? parseBundle(b) : null; } catch (e) { return { err: errMsg(e) }; } }, [b]);
  const poolInfo = useTab(validContract ? contract : null, poolTab, tick);

  if (!validContract) return <p className="hint">Enter the contract address above.</p>;

  const ready = pa?.voucher && pb?.voucher;
  let verdict = null;
  if (ready) {
    const x = pa.voucher, y = pb.voucher;
    const same = x.tabId === y.tabId && x.supplier.toLowerCase() === y.supplier.toLowerCase() && x.number === y.number;
    const differ = x.cumulativeAmount !== y.cumulativeAmount;
    verdict = same && differ
      ? { ok: true, text: "Same tab, supplier and number but different contents. This is equivocation." }
      : { ok: false, text: "These do not conflict: they need the same tab, supplier and number, with different contents." };
  }

  return (
    <>
      <section className="card">
        <h2>Report a cheating trader</h2>
        <p className="muted">
          Paste two vouchers the same trader signed with the same number. The contract checks both
          signatures. The reporter earns 10% of the bond; the rest becomes a pool for suppliers.
        </p>
        <label>Voucher A<textarea rows={6} value={a} onChange={(e) => setA(e.target.value)} spellCheck={false} /></label>
        {pa?.err && <p className="err">{pa.err}</p>}
        <label>Voucher B<textarea rows={6} value={b} onChange={(e) => setB(e.target.value)} spellCheck={false} /></label>
        {pb?.err && <p className="err">{pb.err}</p>}
        {verdict && <p className={verdict.ok ? "ok" : "err"}>{verdict.text}</p>}
        <button
          disabled={!account || !ready}
          onClick={() =>
            run("Report equivocation", async () => {
              await tx("reportEquivocation", [pa.voucher, pa.signature, pb.voucher, pb.signature]);
              return { msg: "Trader slashed. Bounty paid to your wallet; the rest is a pool suppliers can still redeem from." };
            })
          }
        >
          Submit proof of fraud
        </button>
      </section>

      <section className="card">
        <h2>Burn a slashed pool</h2>
        <p className="muted">After the window ends, whatever suppliers did not claim from a slashed tab is burned.</p>
        <div className="row">
          <input className="narrow" placeholder="tab id" value={poolTab} onChange={(e) => setPoolTab(e.target.value.replace(/\D/g, ""))} />
          <button
            className="ghost"
            disabled={!account || !poolTab}
            onClick={() => run("Burn pool", async () => { await tx("burnSlashedPool", [BigInt(poolTab)]); return { msg: "Pool burned." }; })}
          >
            Burn pool
          </button>
        </div>
        <TabCard tab={poolInfo} tabId={poolTab} />
      </section>
    </>
  );
}
