const MIGRATED_FLAG = "volt_migrated_v1";

export function migrateLegacyStorage() {
  if (typeof window === "undefined") return;
  try {
    if (localStorage.getItem(MIGRATED_FLAG)) return;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("liftiq_")) keys.push(k);
    }
    for (const oldKey of keys) {
      const newKey = "volt_" + oldKey.slice("liftiq_".length);
      if (localStorage.getItem(newKey) === null) {
        const val = localStorage.getItem(oldKey);
        if (val !== null) localStorage.setItem(newKey, val);
      }
      localStorage.removeItem(oldKey);
    }
    localStorage.setItem(MIGRATED_FLAG, "1");
  } catch {}
}
