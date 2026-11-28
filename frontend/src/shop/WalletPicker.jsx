import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Deep links that reopen this exact page inside a wallet app's built-in browser, where window.ethereum exists. */
function wallets() {
  const url = window.location.href;
  const enc = encodeURIComponent(url);
  return [
    { name: "MetaMask", href: `https://metamask.app.link/dapp/${url.replace(/^https?:\/\//, "")}` },
    { name: "Coinbase Wallet", href: `https://go.cb-w.com/dapp?cb_url=${enc}` },
    { name: "Trust Wallet", href: `https://link.trustwallet.com/open_url?coin_id=60&url=${enc}` },
  ];
}

export default function WalletPicker({ open, onOpenChange }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Open in a wallet app</DialogTitle>
          <DialogDescription>
            Phone browsers have no built-in wallet. Pick a wallet app to reopen this page inside it, then connect there.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {wallets().map((w) => (
            <Button key={w.name} variant="outline" className="justify-between" asChild>
              <a href={w.href}>
                {w.name} <ExternalLink className="size-4" />
              </a>
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Using Core or another wallet? Open its in-app browser and paste this page's address there.
        </p>
      </DialogContent>
    </Dialog>
  );
}
