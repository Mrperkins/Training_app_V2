import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { migrateLegacyStorage } from "./lib/storage-migration";

migrateLegacyStorage();

createRoot(document.getElementById("root")!).render(<App />);
