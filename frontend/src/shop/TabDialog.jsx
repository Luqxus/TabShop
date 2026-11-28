import { useEffect, useState } from "react";
import { decodeEventLog, parseEther } from "viem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { abi, symbol } from "@/chain.js";
import { fmt, load, save, short } from "@/lib/utils";
import { tabsKey } from "@/lib/vouchers";

const STATUS_STYLE = { 1: "success", 2: "warning", 3: "secondary", 4: "destructive" };
const STATUS_NAME = { 1: "Open", 2: "Closing", 3: "Closed", 4: "Slashed" };

export default function TabDialog({ open, onOpenChange, ctx, onConnect }) {
  const { account, contract, validContract, activeTabId, setActiveTabId, tab, run, tx } = ctx;
  const [bond, setBond] = useState("0.1");
  const [topUp, setTopUp] = useState("0.01");
  const [myTabs, setMyTabs] = useState([]);
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));

  useEffect(() => {
    if (account && validContract) setMyTabs(load(tabsKey(contract, account), []));
  }, [account, contract, validContract, open]);

  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  const mine = tab && !tab.missing && account && tab.trader.toLowerCase() === account.toLowerCase();
  const waiting = tab && !tab.missing && tab.closeAt > now;

  const openTab = () =>
    run("Open tab", async () => {
      const receipt = await tx("openTab", [], parseEther(bond));
      for (const log of receipt.logs) {
        try {
          const ev = decodeEventLog({ abi, data: log.data, topics: log.topics });
          if (ev.eventName === "TabOpened") {
            const id = String(Number(ev.args.tabId));
            const next = [...myTabs, Number(id)];
            setMyTabs(next);
            save(tabsKey(contract, account), next);
            setActiveTabId(id);
            return { msg: `Tab #${id} opened with a ${bond} ${symbol} bond. You can start shopping.` };
          }
        } catch {
          /* not our event */
        }
      }
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Your tab</DialogTitle>
          <DialogDescription>
            A tab is a bond you lock once. Every purchase after that is a free, signed voucher that suppliers cash out from the bond.
          </DialogDescription>
        </DialogHeader>

        {!account ? (
          <Button size="lg" onClick={onConnect}>Connect wallet</Button>
        ) : !validContract ? (
          <p className="text-sm text-destructive">No TabProof contract is configured. Set one in Settings.</p>
        ) : (
          <div className="grid gap-5">
            {myTabs.length > 0 && (
              <div className="grid gap-2">
                <Label htmlFor="tab-select">Active tab</Label>
                <select
                  id="tab-select"
                  value={activeTabId}
                  onChange={(e) => setActiveTabId(e.target.value)}
                  className="h-10 rounded-lg border border-border bg-card px-3 text-sm"
                >
                  <option value="">Select a tab…</option>
                  {myTabs.map((t) => (
                    <option key={t} value={t}>Tab #{t}</option>
                  ))}
                </select>
              </div>
            )}

            {tab && !tab.missing && (
              <div className="grid gap-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Tab #{activeTabId}</span>
                  <Badge variant={STATUS_STYLE[tab.status]}>{STATUS_NAME[tab.status]}</Badge>
                </div>
                <div className="text-3xl font-bold tracking-tight">{fmt(tab.bond)}</div>
                <div className="text-xs text-muted-foreground">
                  bond remaining · trader {short(tab.trader)}
                  {(tab.status === 2 || tab.status === 4) &&
                    (waiting ? ` · window ends in ${tab.closeAt - now}s` : " · window over")}
                </div>

                {mine && tab.status === 1 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input className="w-28" value={topUp} onChange={(e) => setTopUp(e.target.value)} inputMode="decimal" aria-label="Top-up amount" />
                    <Button variant="outline" onClick={() => run("Top up", async () => { await tx("topUp", [BigInt(activeTabId)], parseEther(topUp)); })}>
                      Top up
                    </Button>
                    <Button variant="outline" onClick={() => run("Start close", async () => { await tx("startClose", [BigInt(activeTabId)]); return { msg: "Closing started. Suppliers can still redeem during the window." }; })}>
                      Start close
                    </Button>
                  </div>
                )}
                {tab.status === 2 && (
                  <Button variant="outline" disabled={waiting} onClick={() => run("Finalize close", async () => { await tx("finalizeClose", [BigInt(activeTabId)]); return { msg: "Tab closed. Unspent bond refunded." }; })}>
                    {waiting ? `Refund available in ${tab.closeAt - now}s` : "Finalize close and refund"}
                  </Button>
                )}
                {tab.status === 4 && (
                  <p className="text-sm text-destructive">
                    This tab was slashed after conflicting vouchers were proven. Open a new tab to keep shopping.
                  </p>
                )}
              </div>
            )}

            <Separator />

            <div className="grid gap-2">
              <Label htmlFor="bond">Open a new tab</Label>
              <div className="flex items-center gap-2">
                <Input id="bond" value={bond} onChange={(e) => setBond(e.target.value)} inputMode="decimal" />
                <span className="text-sm text-muted-foreground">{symbol}</span>
                <Button onClick={openTab}>Lock bond</Button>
              </div>
              <p className="text-xs text-muted-foreground">One transaction. Everything after is gas-free.</p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
