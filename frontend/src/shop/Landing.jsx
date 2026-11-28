import { ArrowUpRight, Check, ChevronDown, Gavel, Lock, PenLine, Banknote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import ProductCard from "./ProductCard.jsx";
import { productById } from "./products.js";

/** Pill button with the round arrow chip used across the page. */
function ArrowButton({ children, onClick, href, variant = "default", className }) {
  const inner = (
    <>
      <span className="px-2">{children}</span>
      <span className="grid size-10 place-items-center rounded-full bg-background text-foreground">
        <ArrowUpRight className="size-4" />
      </span>
    </>
  );
  const cls = cn("h-12 gap-1 rounded-full pl-4 pr-1", className);
  return href ? (
    <Button asChild variant={variant} className={cls}>
      <a href={href}>{inner}</a>
    </Button>
  ) : (
    <Button variant={variant} className={cls} onClick={onClick}>
      {inner}
    </Button>
  );
}

/** Stack of voucher cards: the product explained as a picture. */
function VoucherStack() {
  return (
    <div className="relative mx-auto h-[400px] w-full max-w-md select-none" aria-hidden>
      <div className="absolute left-2 top-2 w-[78%] -rotate-6 rounded-3xl border border-border bg-card/80 p-5 shadow-sm">
        <div className="text-xs text-muted-foreground">Voucher #1 · Brewline</div>
        <div className="mt-1 text-2xl font-semibold tracking-tight">0.0012 AVAX</div>
        <div className="mt-2 text-xs text-muted-foreground">Running total 0.0012</div>
      </div>

      <div className="absolute right-0 top-24 w-[82%] rotate-3 rounded-3xl border border-border bg-card p-5 shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Voucher #2 · Stride Co.</span>
          <Badge variant="success">Signed · 0 gas</Badge>
        </div>
        <div className="mt-1 text-3xl font-semibold tracking-tight">0.0115 AVAX</div>
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-muted px-3 py-2 font-mono text-[11px] text-muted-foreground">
          <PenLine className="size-3.5 shrink-0" />
          <span className="truncate">0x9f3a41c7…d02b81c21b</span>
        </div>
      </div>

      <div className="absolute bottom-0 left-6 w-[86%] -rotate-2 rounded-3xl bg-primary p-5 text-primary-foreground shadow-xl">
        <div className="flex items-center justify-between text-xs opacity-70">
          <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5" /> Bond locked</span>
          <span>Tab #1</span>
        </div>
        <div className="mt-1 text-3xl font-semibold tracking-tight">0.05 AVAX</div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-primary-foreground/20">
          <div className="h-full w-[23%] rounded-full bg-brand" />
        </div>
        <div className="mt-2 flex justify-between text-[11px] opacity-70">
          <span>0.0127 committed</span>
          <span>0.0373 free</span>
        </div>
      </div>
    </div>
  );
}

const STEPS = [
  { icon: Lock, title: "Lock a bond", text: "One transaction puts a bond into the contract. It is the only time you pay gas." },
  { icon: PenLine, title: "Shop by signing", text: "Each purchase is a numbered voucher with a running total. Signing is instant and free." },
  { icon: Banknote, title: "Suppliers cash out", text: "A supplier redeems the latest voucher whenever they like and is paid straight from the bond." },
  { icon: Gavel, title: "Cheats lose the bond", text: "Two different vouchers with the same number prove fraud. The tab is slashed, honest suppliers still get paid." },
];

const FAQ = [
  ["What is the bond for?", "It is the supplier's security. A promise alone is not enough, so the bond sits in the contract and every voucher is backed by it."],
  ["Do suppliers pay gas to accept a sale?", "No. Accepting a voucher is just receiving a signed message. They only pay gas, if they choose to, when they redeem."],
  ["What if the trader signs more than the bond covers?", "Payouts are capped at what is left in the bond, first come first served. Suppliers can check the bond before accepting a voucher and redeem promptly."],
  ["What stops a trader from cheating?", "Voucher numbers only go up. Signing two different vouchers with the same number is provable on-chain and costs the trader the whole bond."],
  ["Is this real money?", "No. This is a prototype on the Avalanche Fuji testnet using free test tokens."],
];

const FEATURED = ["denim", "leather", "glide", "portafilter"];

export default function Landing({ go, onOpenTab, onAdd, cart }) {
  const arrivals = FEATURED.map((id) => productById[id]);
  const qtyOf = (id) => cart.find((l) => l.id === id)?.qty ?? 0;

  return (
    <div className="grid gap-24 pb-8">
      {/* Hero */}
      <section className="grid items-center gap-10 overflow-hidden rounded-[2rem] bg-secondary p-8 md:p-12 lg:grid-cols-[1.15fr_1fr] lg:p-16">
        <div className="grid gap-6">
          <Badge variant="outline" className="w-fit bg-card/70 px-3 py-1">
            Avalanche Fuji · test tokens only
          </Badge>
          <h1 className="text-5xl font-semibold leading-[0.95] tracking-tight md:text-6xl lg:text-7xl">
            Shopping that pays by <span className="text-brand">signature</span>.
          </h1>
          <p className="max-w-md text-base text-muted-foreground md:text-lg">
            Lock a bond once. Every purchase after is a signed voucher: instant, free, and backed by money suppliers can see.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <ArrowButton onClick={() => go("shop")}>Start shopping</ArrowButton>
            <ArrowButton variant="outline" href="#how" className="bg-card">How it works</ArrowButton>
          </div>
          <dl className="mt-2 grid max-w-md grid-cols-3 gap-4 text-sm">
            {[
              ["0", "gas per purchase"],
              ["1", "bond to lock"],
              ["10%", "bounty for catching cheats"],
            ].map(([n, l]) => (
              <div key={l}>
                <dt className="text-2xl font-semibold tracking-tight">{n}</dt>
                <dd className="text-xs text-muted-foreground">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
        <VoucherStack />
      </section>

      {/* Fresh arrivals */}
      <section className="grid gap-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="max-w-xl text-4xl font-semibold leading-[1.02] tracking-tight md:text-5xl">
            Fresh arrivals and new selections.
          </h2>
          <Button variant="outline" className="h-11 rounded-full bg-card px-5" onClick={() => go("shop")}>
            View all
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {arrivals.map((p) => (
            <ProductCard key={p.id} product={p} qty={qtyOf(p.id)} onAdd={onAdd} />
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="grid scroll-mt-24 gap-8">
        <div className="text-center">
          <Badge variant="outline" className="bg-card px-3 py-1">How it works</Badge>
          <h2 className="mx-auto mt-4 max-w-2xl text-4xl font-semibold leading-[1.02] tracking-tight md:text-5xl">
            Four steps. One signature each.
          </h2>
        </div>
        <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="flex flex-col gap-4 rounded-[1.75rem] border border-border bg-card p-6">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-full bg-secondary">
                  <Icon className="size-5" />
                </span>
                <span className="text-5xl font-semibold tracking-tight text-muted-foreground/30">{i + 1}</span>
              </div>
              <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
              <p className="text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Protection / offer card */}
      <section className="grid overflow-hidden rounded-[2rem] bg-gradient-to-br from-secondary to-amber-100/60 dark:to-amber-900/20 lg:grid-cols-2">
        <div className="grid place-items-center p-10">
          <div className="grid w-full max-w-sm gap-3">
            {["Numbers only go up", "Running totals, no double-pay", "Time to redeem before refunds", "Cheats forfeit the bond"].map((t) => (
              <div key={t} className="flex items-center gap-3 rounded-2xl bg-card px-4 py-3 shadow-sm">
                <span className="grid size-6 place-items-center rounded-full bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">
                  <Check className="size-3.5" />
                </span>
                <span className="text-sm font-medium">{t}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="grid content-center gap-5 bg-card/70 p-10 md:p-14">
          <Badge variant="outline" className="w-fit bg-card">Protection</Badge>
          <h2 className="text-4xl font-semibold leading-[1.02] tracking-tight">
            Honest suppliers can't be tricked.
          </h2>
          <p className="text-muted-foreground">
            Every voucher carries a rising number and a running total, so only the newest one ever counts. If a trader signs two
            different vouchers with the same number, anyone can prove it on-chain and the bond is slashed.
          </p>
          <div className="flex flex-wrap gap-3">
            <ArrowButton onClick={() => go("suppliers")}>See the cheat demo</ArrowButton>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="grid scroll-mt-24 gap-8 lg:grid-cols-[1fr_1.6fr]">
        <div className="grid content-start gap-4">
          <Badge variant="outline" className="w-fit bg-card px-3 py-1">FAQs</Badge>
          <h2 className="text-4xl font-semibold leading-[1.02] tracking-tight md:text-5xl">Questions, answered.</h2>
        </div>
        <div className="grid gap-3">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group rounded-2xl border border-border bg-card px-5 py-4 open:shadow-sm">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-3 text-sm text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="grid gap-6 rounded-[2rem] bg-primary p-10 text-primary-foreground md:p-16">
        <h2 className="max-w-3xl text-5xl font-semibold leading-[0.95] tracking-tight md:text-7xl">Ready to open a tab?</h2>
        <p className="max-w-lg text-primary-foreground/70">
          It takes one transaction and a little test AVAX. After that, every purchase is just a signature.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="brand" className="h-12 gap-1 rounded-full pl-5 pr-1" onClick={onOpenTab}>
            <span className="px-2">Open a tab</span>
            <span className="grid size-10 place-items-center rounded-full bg-white text-neutral-900">
              <ArrowUpRight className="size-4" />
            </span>
          </Button>
          <Button
            variant="ghost"
            className="h-12 rounded-full px-5 text-primary-foreground hover:bg-primary-foreground/10"
            onClick={() => go("shop")}
          >
            Or browse first
          </Button>
        </div>
      </section>
    </div>
  );
}
