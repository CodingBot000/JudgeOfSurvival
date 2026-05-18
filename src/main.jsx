import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Capacitor, SystemBarType, SystemBars } from "@capacitor/core";
import App from "./App.jsx";
import "./styles.css";

if (Capacitor.isNativePlatform()) {
  SystemBars.hide({ bar: SystemBarType.StatusBar }).catch(() => {});
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
