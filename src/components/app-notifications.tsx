import { Toaster } from "sonner";
import { useUiPreferences } from "../lib/preferences";

export function AppNotifications() {
  const theme = useUiPreferences((state) => state.theme);
  return <Toaster closeButton position="top-right" richColors theme={theme} />;
}
