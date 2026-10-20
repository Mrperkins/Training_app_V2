import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { migrateLegacyStorage } from "./lib/storage-migration";
import { installAiLimitInterceptor } from "./lib/ai-limit";

migrateLegacyStorage();
installAiLimitInterceptor();

createRoot(document.getElementById("root")!).render(<App />);
