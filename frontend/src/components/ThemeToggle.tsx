import { Moon, Sun } from "lucide-react";
import { useTheme } from "../theme";

export default function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const targetTheme = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${targetTheme} mode`}
      data-tooltip={compact ? `Switch to ${targetTheme} mode` : undefined}
      className={`${compact ? "icon-tooltip" : ""} inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50 ${
        compact ? "h-10 w-10 p-0" : "w-full"
      }`}
    >
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
      {!compact && <span>{targetTheme === "dark" ? "Dark mode" : "Light mode"}</span>}
    </button>
  );
}
