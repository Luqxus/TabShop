import { Toaster as Sonner } from "sonner";

/** App toasts, themed with the shop's tokens. Follows the system light/dark setting. */
export function Toaster(props) {
  return (
    <Sonner
      position="bottom-right"
      theme="system"
      closeButton
      visibleToasts={4}
      style={{
        "--normal-bg": "var(--card)",
        "--normal-text": "var(--card-foreground)",
        "--normal-border": "var(--border)",
        "--border-radius": "1rem",
        fontFamily: "var(--font-sans)",
      }}
      toastOptions={{
        classNames: {
          toast: "!shadow-lg",
          description: "!text-muted-foreground",
          success: "[&_[data-icon]]:!text-emerald-600",
          error: "!border-destructive/50 [&_[data-icon]]:!text-destructive",
          loading: "[&_[data-icon]]:!text-muted-foreground",
        },
      }}
      {...props}
    />
  );
}
