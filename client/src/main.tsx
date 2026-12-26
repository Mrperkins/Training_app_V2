import { createRoot } from "react-dom/client";
import App from "./App";
import { installErrorReporting } from "./lib/monitor";
import "./index.css";
import { migrateLegacyStorage } from "./lib/storage-migration";
import { installAiLimitInterceptor } from "./lib/ai-limit";

// iPhones zoom the page in whenever a small text box is tapped. This stops that
// jump there without taking pinch-zoom away from anyone (Safari ignores the
// limit for pinching; Android doesn't, so it isn't set for everyone).
if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (viewport) viewport.content += ", maximum-scale=1";
}

installErrorReporting();
migrateLegacyStorage();
installAiLimitInterceptor();

createRoot(document.getElementById("root")!).render(<App />);
