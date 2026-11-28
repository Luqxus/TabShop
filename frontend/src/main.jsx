import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { CurrencyProvider } from "@/lib/currency";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <CurrencyProvider>
    <App />
  </CurrencyProvider>,
);
