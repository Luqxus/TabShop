import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import ProductCard from "./ProductCard.jsx";
import { PRODUCTS, SUPPLIERS } from "./products.js";

const PAGE_SIZE = 20;

export default function Catalog({ cart, onAdd }) {
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);

  const products = PRODUCTS.filter((p) => filter === "all" || p.supplier === filter);
  const pages = Math.max(1, Math.ceil(products.length / PAGE_SIZE));
  const visible = products.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const qtyOf = (id) => cart.find((l) => l.id === id)?.qty ?? 0;

  useEffect(() => setPage(0), [filter]);

  const goTo = (next) => {
    setPage(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const chips = [["all", "All"], ...Object.values(SUPPLIERS).map((s) => [s.id, s.name])];

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">Shop</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {PRODUCTS.length} products from {Object.keys(SUPPLIERS).length} suppliers, all paid from one tab.
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by supplier">
          {chips.map(([id, label]) => (
            <button
              key={id}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={cn(
                "h-10 cursor-pointer rounded-full border px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filter === id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card hover:bg-muted",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {visible.map((p) => (
          <ProductCard key={p.id} product={p} qty={qtyOf(p.id)} onAdd={onAdd} />
        ))}
      </div>

      {pages > 1 && (
        <nav className="mx-auto flex w-full max-w-xl items-center gap-4" aria-label="Product pages">
          <button
            onClick={() => goTo(Math.max(0, page - 1))}
            disabled={page === 0}
            className="h-12 cursor-pointer rounded-full bg-card px-6 font-medium shadow-sm transition-opacity hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          >
            Previous
          </button>
          <div
            className="relative h-px flex-1 bg-border"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={pages}
            aria-valuenow={page + 1}
            aria-label={`Page ${page + 1} of ${pages}`}
          >
            <div
              className="absolute inset-y-[-1px] left-0 h-[2px] bg-foreground transition-all duration-300"
              style={{ width: `${((page + 1) / pages) * 100}%` }}
            />
          </div>
          <button
            onClick={() => goTo(Math.min(pages - 1, page + 1))}
            disabled={page >= pages - 1}
            className="h-12 cursor-pointer rounded-full bg-card px-6 font-medium shadow-sm transition-opacity hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
