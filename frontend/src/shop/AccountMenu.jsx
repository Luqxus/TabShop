import { useState } from "react";
import { ChevronDown, Copy, ExternalLink, Globe, LogOut } from "lucide-react";
import { addressUrl } from "@/chain.js";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { COUNTRIES, flag, useCurrency } from "@/lib/currency";
import { short } from "@/lib/utils";

/**
 * Top-bar account control. Signed in: the wallet address opens a menu with location and log out.
 * Signed out: a Connect button plus a location button using the same menu.
 */
export default function AccountMenu({ account, onConnect, onLogout }) {
  const { country, countryCode, setCountry, rate, rateLabel } = useCurrency();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(account);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  const trigger = account ? (
    <Button variant="outline" className="h-9 gap-2 rounded-full px-3 font-mono text-sm" aria-label="Account menu">
      <span aria-hidden>{flag(countryCode)}</span>
      {short(account)}
      <ChevronDown className="size-3.5 opacity-60" />
    </Button>
  ) : (
    <Button variant="outline" size="icon" className="size-9 rounded-full" aria-label={`Location: ${country.name}`}>
      <span aria-hidden className="text-base">{flag(countryCode)}</span>
    </Button>
  );

  return (
    <div className="flex items-center gap-2">
      {!account && (
        <Button size="sm" onClick={onConnect}>Connect wallet</Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {account && (
            <>
              <DropdownMenuLabel>Signed in as</DropdownMenuLabel>
              <div className="px-2.5 pb-1 font-mono text-sm">{short(account)}</div>
              <DropdownMenuItem onSelect={(e) => { e.preventDefault(); copy(); }}>
                <Copy /> {copied ? "Copied" : "Copy address"}
              </DropdownMenuItem>
              {addressUrl(account) && (
                <DropdownMenuItem asChild>
                  <a href={addressUrl(account)} target="_blank" rel="noreferrer">
                    <ExternalLink /> View on explorer
                  </a>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
            </>
          )}

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Globe />
              <span className="flex-1">
                <span className="block leading-tight">Location</span>
                <span className="block text-xs text-muted-foreground">
                  {flag(countryCode)} {country.name} · {country.currency}
                </span>
              </span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-72 w-60 overflow-y-auto">
              <DropdownMenuRadioGroup value={countryCode} onValueChange={setCountry}>
                {COUNTRIES.map((c) => (
                  <DropdownMenuRadioItem key={c.code} value={c.code}>
                    <span aria-hidden>{flag(c.code)}</span>
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className="text-xs text-muted-foreground">{c.currency}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          <p className="px-2.5 py-1.5 text-[11px] leading-snug text-muted-foreground">
            {rate == null
              ? "Live rate unavailable, showing AVAX."
              : `1 AVAX ≈ ${rateLabel}. Indicative: test tokens have no value.`}
          </p>

          {account && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive onSelect={onLogout}>
                <LogOut /> Log out
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
