import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { useTheme } from "@/components/theme-provider";

export function ThemeToggle(): React.JSX.Element {
  const { resolvedTheme, toggleTheme } = useTheme();
  const label = resolvedTheme === "dark" ? "切换到浅色主题" : "切换到深色主题";

  return (
    <Tooltip label={label}>
      <Button variant="ghost" size="icon" aria-label={label} onClick={toggleTheme}>
        {resolvedTheme === "dark" ? (
          <Sun aria-hidden="true" />
        ) : (
          <Moon aria-hidden="true" />
        )}
      </Button>
    </Tooltip>
  );
}
