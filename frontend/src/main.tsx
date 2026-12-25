
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import ThemeProvider from "./ThemeProvider";
import { THEME_STORAGE_KEY } from "./theme";
import "./index.css";

document.documentElement.classList.toggle(
  "dark",
  localStorage.getItem(THEME_STORAGE_KEY) === "dark"
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>
);
