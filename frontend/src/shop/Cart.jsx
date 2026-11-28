import { useMemo } from "react";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCurrency } from "@/lib/currency";
import { useLaneMap } from "@/lib/hooks";
import { fmt, load, save } from "@/lib/utils";
import { bigMax, latestBySupplier, loadVouchers, ordersKey, saveVouchers, signVoucher } from "@/lib/vouchers";
import { productById, SUPPLIERS } from "./products.js";

/** Outstanding (signed but not yet redeemed) amount and spendable headroom on a tab. */
export function useTabBudget({ contract, account, activeTabId, tab, tick }) {
  const pairs = useMemo(
    () => (activeTabId ? Object.values(SUPPLIERS).map((s) => [activeTabId, s.address]) : []),
    [activeTabId],
  );
  const lanes = useLaneMap(contract, pairs, tick);
  const vouchers = useMemo(
    () => (account && contract ? loadVouchers(contract, account)[activeTabId] || [] : []),
    // tick forces a re-read after checkout writes new vouchers
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contract, account, activeTabId, tick],
  );
  const latest = useMemo(() => latestBySupplier(vouchers), [vouchers]);

  let outstanding = 0n;
  for (const s of Object.values(SUPPLIERS)) {
    const k = s.address.toLowerCase();
    const signed = latest[k] ? BigInt(latest[k].voucher.cumulativeAmount) : 0n;
    const paid = lanes[`${activeTabId}:${k}`]?.paid ?? 0n;
    if (signed > paid) outstanding += signed - paid;
  }
  const bond = tab && !tab.missing ? tab.bond : 0n;
  const headroom = bond > outstanding ? bond - outstanding : 0n;
  return { lanes, latest, outstanding, headroom, bond };
}

export default function Cart({ open, onOpenChange, cart, setCart, ctx, budget, onNeedTab, onPaid }) {
  const { account, contract, validContract, activeTabId, tab, run, progress } = ctx;
  const { fiat, avax } = useCurrency();
  const lines = cart.map((l) => ({ ...l, product: productById[l.id] })).filter((l) => l.product);
  const total = lines.reduce((s, l) => s + l.product.wei * BigInt(l.qty), 0n);
  const bySupplier = Object.values(SUPPLIERS)
    .map((s) => ({
      supplier: s,
      lines: lines.filter((l) => l.product.supplier === s.id),
    }))
    .filter((g) => g.lines.length);

  const tabOpen = tab && !tab.missing && tab.status === 1;
  const over = total > budget.headroom;

  const setQty = (id, qty) =>
    setCart((c) => (qty <= 0 ? c.filter((l) => l.id !== id) : c.map((l) => (l.id === id ? { ...l, qty } : l))));

  function checkout() {
    return run("Checkout", async () => {
      const tabId = activeTabId;
      const signedLines = [];
      const bundles = [];
      for (const [i, g] of bySupplier.entries()) {
        const amount = g.lines.reduce((s, l) => s + l.product.wei * BigInt(l.qty), 0n);
        const key = g.supplier.address.toLowerCase();
        const local = budget.latest[key];
        const chain = budget.lanes[`${tabId}:${key}`] || { lastNumber: 0n, paid: 0n };
        // Continue from whichever is further ahead: this browser's history or the chain.
        const number = bigMax(local ? BigInt(local.voucher.number) : 0n, chain.lastNumber) + 1n;
        const cumulative = bigMax(local ? BigInt(local.voucher.cumulativeAmount) : 0n, chain.paid) + amount;
        progress(`Sign voucher ${i + 1} of ${bySupplier.length} in your wallet…`);
        bundles.push(
          await signVoucher({
            account,
            contract,
            voucher: { tabId: BigInt(tabId), supplier: g.supplier.address, number, cumulativeAmount: cumulative },
          }),
        );
        signedLines.push({
          supplier: g.supplier.id,
          address: g.supplier.address,
          number: number.toString(),
          cumulative: cumulative.toString(),
          amount: amount.toString(),
        });
      }

      const all = loadVouchers(contract, account);
      saveVouchers(contract, account, { ...all, [tabId]: [...(all[tabId] || []), ...bundles] });

      const orders = load(ordersKey(contract, account), []);
      save(ordersKey(contract, account), [
        {
          id: Date.now(),
          ts: new Date().toISOString(),
          tabId: String(tabId),
          total: total.toString(),
          items: lines.map((l) => ({ id: l.id, name: l.product.name, qty: l.qty, wei: l.product.wei.toString() })),
          lines: signedLines,
        },
        ...orders,
      ]);

      setCart([]);
      onOpenChange(false);
      onPaid();
      return { msg: `Order placed: ${bundles.length} voucher${bundles.length > 1 ? "s" : ""} signed off-chain, no gas spent.` };
    });
  }

  let cta;
  if (!account) cta = <Button size="lg" onClick={onNeedTab}>Connect wallet to pay</Button>;
  else if (!validContract) cta = <Button size="lg" disabled>No contract configured</Button>;
  else if (!tabOpen) cta = <Button size="lg" onClick={onNeedTab}>Open a tab to pay</Button>;
  else
    cta = (
      <Button size="lg" disabled={!lines.length || over} onClick={checkout}>
        Pay with Tab · {fmt(total)}
      </Button>
    );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Your cart</SheetTitle>
          <SheetDescription>Paid by signing vouchers against your bonded tab.</SheetDescription>
        </SheetHeader>

        {lines.length === 0 ? (
          <div className="grid flex-1 place-items-center text-center text-muted-foreground">
            <div className="grid gap-2">
              <ShoppingBag className="mx-auto size-10" />
              <p>Your cart is empty.</p>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Keep shopping</Button>
            </div>
          </div>
        ) : (
          <div className="-mx-1 flex-1 overflow-y-auto px-1">
            {bySupplier.map((g, i) => (
              <div key={g.supplier.id} className="grid gap-3 pb-4">
                {i > 0 && <Separator className="mb-1" />}
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{g.supplier.name}</span>
                  <Badge variant="secondary">1 voucher</Badge>
                </div>
                {g.lines.map(({ id, qty, product }) => (
                  <div key={id} className="flex items-center gap-3">
                    <img src={product.image} alt="" className="size-14 shrink-0 rounded-xl bg-muted object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{product.name}</div>
                      <div className="text-xs text-muted-foreground">{fiat(product.wei) ?? avax(product.wei)} each</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button size="icon" variant="outline" className="size-7" aria-label="Decrease quantity" onClick={() => setQty(id, qty - 1)}>
                        <Minus />
                      </Button>
                      <span className="w-6 text-center text-sm tabular-nums">{qty}</span>
                      <Button size="icon" variant="outline" className="size-7" aria-label="Increase quantity" onClick={() => setQty(id, qty + 1)}>
                        <Plus />
                      </Button>
                      <Button size="icon" variant="ghost" className="size-7" aria-label={`Remove ${product.name}`} onClick={() => setQty(id, 0)}>
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {lines.length > 0 && (
          <SheetFooter>
            <Separator />
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Total</span>
              <span className="text-right">
                <span className="block text-lg font-bold">{fiat(total) ?? avax(total)}</span>
                {fiat(total) && <span className="block text-xs text-muted-foreground">{avax(total)}</span>}
              </span>
            </div>
            {tabOpen && (
              <div className="text-xs text-muted-foreground">
                Tab #{activeTabId} has {fmt(budget.headroom)} of uncommitted bond.
              </div>
            )}
            {tabOpen && over && (
              <p className="text-sm text-destructive">
                This order is larger than your available bond. Top up the tab to continue.
              </p>
            )}
            {cta}
            <p className="text-center text-xs text-muted-foreground">
              Checkout costs no gas. You'll sign one message per supplier.
            </p>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}

