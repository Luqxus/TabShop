import { useEffect, useMemo, useState } from "react";
import { PackageCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLaneMap } from "@/lib/hooks";
import { fmt, load } from "@/lib/utils";
import { ordersKey } from "@/lib/vouchers";
import { SUPPLIERS } from "./products.js";

export default function Orders({ ctx }) {
  const { account, contract, validContract, tick } = ctx;
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    setOrders(account && validContract ? load(ordersKey(contract, account), []) : []);
  }, [account, contract, validContract, tick]);

  const pairs = useMemo(() => {
    const seen = new Map();
    for (const o of orders) for (const l of o.lines) seen.set(`${o.tabId}:${l.address.toLowerCase()}`, [o.tabId, l.address]);
    return [...seen.values()];
  }, [orders]);
  const lanes = useLaneMap(validContract ? contract : null, pairs, tick);

  if (!account) return <Empty text="Connect your wallet to see your orders." />;
  if (orders.length === 0) return <Empty text="No orders yet. Add something to your cart and pay with your tab." />;

  return (
    <div className="grid gap-4">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Orders</h2>
        <p className="text-sm text-muted-foreground">
          Each order is a signed voucher per supplier. It becomes "Settled" once the supplier redeems it on-chain.
        </p>
      </div>
      {orders.map((o) => (
        <Card key={o.id}>
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-base">Order #{String(o.id).slice(-5)}</CardTitle>
              <div className="mt-1 text-xs text-muted-foreground">
                {new Date(o.ts).toLocaleString()} · Tab #{o.tabId}
              </div>
            </div>
            <div className="text-lg font-bold">{fmt(BigInt(o.total))}</div>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="text-sm text-muted-foreground">
              {o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}
            </div>
            <div className="grid gap-2">
              {o.lines.map((l) => {
                const lane = lanes[`${o.tabId}:${l.address.toLowerCase()}`];
                const settled = lane && lane.paid >= BigInt(l.cumulative);
                return (
                  <div key={l.supplier + l.number} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
                    <span className="font-medium">{SUPPLIERS[l.supplier]?.name ?? l.supplier}</span>
                    <span className="text-muted-foreground">
                      voucher #{l.number} · {fmt(BigInt(l.amount))}
                    </span>
                    {lane ? (
                      <Badge variant={settled ? "success" : "warning"}>{settled ? "Settled" : "Awaiting settlement"}</Badge>
                    ) : (
                      <Badge variant="outline">…</Badge>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Empty({ text }) {
  return (
    <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border py-20 text-center text-muted-foreground">
      <PackageCheck className="size-10" />
      <p>{text}</p>
    </div>
  );
}
