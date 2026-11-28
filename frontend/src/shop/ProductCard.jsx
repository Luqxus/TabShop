import { ShoppingBag } from "lucide-react";
import { useCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { SUPPLIERS } from "./products.js";

// Image tile with a chamfered top-left corner. The cut is proportional, so it scales with the card.
const CHAMFER = "[clip-path:polygon(18%_0,100%_0,100%_100%,0_100%,0_14%)]";

export default function ProductCard({ product, qty = 0, onAdd }) {
  const supplier = SUPPLIERS[product.supplier];
  const inCart = qty > 0;
  const { fiat, avax } = useCurrency();
  // Local currency when a rate is available, otherwise AVAX. AVAX is always what a voucher signs.
  const price = fiat(product.wei) ?? avax(product.wei);
  const was = product.wasWei ? (fiat(product.wasWei) ?? avax(product.wasWei)) : null;
  const showAvax = fiat(product.wei) != null;

  return (
    <article className="group flex flex-col gap-4">
      <div className="relative">
        <div className={cn("aspect-[4/5] overflow-hidden rounded-[1.75rem] bg-muted", CHAMFER)}>
          <img
            src={product.image}
            alt={product.name}
            loading="lazy"
            className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </div>
        {product.discount && (
          <span className="absolute left-7 top-7 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-neutral-900 shadow-sm">
            -{product.discount}%
          </span>
        )}
      </div>

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">{supplier.name}</div>
          <h3 className="truncate text-lg font-medium leading-tight">{product.name}</h3>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 whitespace-nowrap">
            <span className="text-xl font-semibold tracking-tight">{price}</span>
            {was && <span className="text-sm text-muted-foreground line-through">{was}</span>}
          </div>
          {showAvax && <div className="text-xs text-muted-foreground">{avax(product.wei)}</div>}
        </div>

        <button
          type="button"
          onClick={() => onAdd(product.id)}
          aria-label={inCart ? `Add another ${product.name} (${qty} in cart)` : `Add ${product.name} to cart`}
          className={cn(
            "relative grid size-14 shrink-0 cursor-pointer place-items-center rounded-full shadow-sm transition-all hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            inCart ? "bg-lime-400 text-neutral-900" : "bg-card text-foreground hover:bg-lime-400 hover:text-neutral-900",
          )}
        >
          <ShoppingBag className="size-5" fill="currentColor" />
          {inCart && (
            <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              {qty}
            </span>
          )}
        </button>
      </div>
    </article>
  );
}
