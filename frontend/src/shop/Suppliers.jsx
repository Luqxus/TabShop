import { useMemo, useState } from "react";
import { parseEther } from "viem";
import { AlertTriangle, Banknote, Gavel } from "lucide-react";
import { voucherFromJson } from "@/chain.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useLaneMap } from "@/lib/hooks";
import { fmt, short } from "@/lib/utils";
import { latestBySupplier, loadVouchers, signVoucher } from "@/lib/vouchers";
import { SUPPLIERS } from "./products.js";

export default function Suppliers({ ctx }) {
  const { account, contract, validContract, activeTabId, tab, run, tx, tick } = ctx;
  const [conflicts, setConflicts] = useState({}); // supplierId -> { a, b }

  const bundles = useMemo(
    () => (account && validContract && activeTabId ? loadVouchers(contract, account)[activeTabId] || [] : []),
    // tick re-reads after new orders
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [account, contract, validContract, activeTabId, tick],
  );
  const latest = useMemo(() => latestBySupplier(bundles), [bundles]);
  const pairs = useMemo(
    () => (activeTabId ? Object.values(SUPPLIERS).map((s) => [activeTabId, s.address]) : []),
    [activeTabId],
  );
  const lanes = useLaneMap(validContract ? contract : null, pairs, tick);

  if (!account || !activeTabId) {
    return (
      <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border py-20 text-center text-muted-foreground">
        <Banknote className="size-10" />
        <p>Connect a wallet and select a tab to see what suppliers can cash out.</p>
      </div>
    );
  }

  const redeem = (s, b) =>
    run(`Settle ${s.name}`, async () => {
      await tx("redeem", [voucherFromJson(b.voucher), b.signature]);
      return { msg: `${s.name} was paid from the bond. Anyone can submit this, the supplier needs no gas.` };
    });

  // Demo only: an honest wallet never signs two vouchers with the same number.
  const cheat = (s, b) =>
    run("Sign conflicting voucher", async () => {
      const v = voucherFromJson(b.voucher);
      const twin = await signVoucher({
        account,
        contract,
        voucher: { ...v, cumulativeAmount: v.cumulativeAmount + parseEther("0.001") },
      });
      setConflicts((c) => ({ ...c, [s.id]: { a: b, b: twin } }));
      return { msg: "Signed a second voucher with the same number. Anyone holding both can slash the tab." };
    });

  const report = (s) =>
    run("Report fraud", async () => {
      const { a, b } = conflicts[s.id];
      await tx("reportEquivocation", [voucherFromJson(a.voucher), a.signature, voucherFromJson(b.voucher), b.signature]);
      setConflicts((c) => ({ ...c, [s.id]: undefined }));
      return { msg: "Trader slashed. The bond is now a pool suppliers can still redeem from." };
    });

  const slashed = tab && !tab.missing && tab.status === 4;

  return (
    <div className="grid gap-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Supplier settlement</h2>
        <p className="text-sm text-muted-foreground">
          Suppliers collect signed vouchers all day for free, then redeem the latest one in a single transaction.
          Only the newest voucher matters: its running total already includes earlier sales.
        </p>
      </div>

      {slashed && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            Tab #{activeTabId} was slashed. The trader forfeits the bond; suppliers can still redeem valid vouchers from the remaining pool.
          </span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Object.values(SUPPLIERS).map((s) => {
          const b = latest[s.address.toLowerCase()];
          const lane = lanes[`${activeTabId}:${s.address.toLowerCase()}`];
          const signed = b ? BigInt(b.voucher.cumulativeAmount) : 0n;
          const paid = lane?.paid ?? 0n;
          const owed = signed > paid ? signed - paid : 0n;
          const conflict = conflicts[s.id];
          return (
            <Card key={s.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{s.name}</CardTitle>
                  <Badge variant="outline">{short(s.address)}</Badge>
                </div>
                <CardDescription>{s.blurb}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <Stat label="Signed total" value={fmt(signed)} />
                  <Stat label="Paid on-chain" value={fmt(paid)} />
                  <Stat label="To collect" value={fmt(owed)} strong />
                </div>
                <div className="text-xs text-muted-foreground">
                  {b ? `Latest voucher #${b.voucher.number}` : "No vouchers for this tab yet."}
                </div>
                <Button disabled={!b || owed === 0n} onClick={() => redeem(s, b)}>
                  <Banknote /> Redeem {owed > 0n ? fmt(owed) : ""}
                </Button>

                {b && !slashed && (
                  <div className="grid gap-2 border-t border-border pt-3">
                    <div className="text-xs font-medium text-muted-foreground">Demo: dishonest trader</div>
                    {!conflict ? (
                      <Button variant="outline" size="sm" onClick={() => cheat(s, b)}>
                        <AlertTriangle /> Sign a conflicting voucher
                      </Button>
                    ) : (
                      <Button variant="destructive" size="sm" onClick={() => report(s)}>
                        <Gavel /> Report fraud and slash the tab
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ label, value, strong }) {
  return (
    <div className="rounded-xl bg-muted px-2 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={strong ? "text-sm font-bold" : "text-sm font-medium"}>{value}</div>
    </div>
  );
}
