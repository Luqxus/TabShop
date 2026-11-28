import { useEffect, useMemo, useState } from "react";
import { abi, publicClient } from "../chain.js";

const ZERO = "0x0000000000000000000000000000000000000000";

export function useTab(contract, tabId, tick) {
  const [tab, setTab] = useState(null);
  useEffect(() => {
    if (!contract || tabId === "" || tabId == null) return setTab(null);
    let live = true;
    (async () => {
      try {
        const [trader, status, closeAt, bond] = await publicClient.readContract({
          address: contract, abi, functionName: "tabs", args: [BigInt(tabId)],
        });
        if (live) setTab(trader === "0x0000000000000000000000000000000000000000" ? { missing: true } : { trader, status, closeAt: Number(closeAt), bond });
      } catch {
        if (live) setTab(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [contract, tabId, tick]);
  return tab;
}


/**
 * Read lane state (last redeemed number, amount paid) for many (tabId, supplier) pairs.
 * Returns a map keyed `${tabId}:${supplier.toLowerCase()}`.
 */
export function useLaneMap(contract, pairs, tick) {
  const [map, setMap] = useState({});
  const key = useMemo(() => JSON.stringify(pairs.map(([t, a]) => [String(t), a.toLowerCase()])), [pairs]);
  useEffect(() => {
    if (!contract || pairs.length === 0) return setMap({});
    let live = true;
    Promise.all(
      pairs.map(async ([tabId, supplier]) => {
        try {
          const [lastNumber, paid] = await publicClient.readContract({
            address: contract, abi, functionName: "lanes", args: [BigInt(tabId), supplier],
          });
          return [`${tabId}:${supplier.toLowerCase()}`, { lastNumber, paid }];
        } catch {
          return [`${tabId}:${supplier.toLowerCase()}`, { lastNumber: 0n, paid: 0n }];
        }
      }),
    ).then((entries) => live && setMap(Object.fromEntries(entries)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contract, key, tick]);
  return map;
}
