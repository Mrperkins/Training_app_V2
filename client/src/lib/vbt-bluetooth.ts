// Task #300 — Web Bluetooth pairing helper for VBT (velocity-based
// training) sensors. Targets generic GATT services that publish a
// "velocity" or "linear position over time" characteristic — the most
// common shipping pattern for GymAware/Vitruve-style wedges and the
// Beast Sensor wrist puck. We don't try to support every vendor proto
// here; the contract is "if the sensor exposes a notify-able
// characteristic on a known service UUID, we'll subscribe and emit
// rep-velocity events". Everything else falls through to the camera
// bar-speed pipeline (`bar-speed.ts`).
//
// Web Bluetooth is unavailable on iOS Safari and on most desktop
// Firefox installs. The helper is designed to fail SOFT — every public
// surface returns a nullable result and the UI uses isSupported() to
// hide pairing controls when the API isn't there.

export interface VbtSample {
  timestampMs: number;
  velocityMps: number; // mean concentric velocity for the rep, m/s
  source: "ble" | "camera" | "manual";
  raw?: unknown;
}

export type VbtSampleHandler = (sample: VbtSample) => void;

// Generic 16-bit "Cycling Speed and Cadence" service is widely used by
// linear-velocity transducers as a piggy-back; we ALSO advertise a
// custom-known wedge service UUID for vendors that ship their own. The
// browser permits multiple optional services in a single requestDevice
// filter so we list both.
const CSC_SERVICE = 0x1816; // Cycling Speed and Cadence
const VBT_VENDOR_SERVICE = "0000fff0-0000-1000-8000-00805f9b34fb"; // common Nordic UART-style fallback

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== "undefined"
    && typeof (navigator as Navigator & { bluetooth?: unknown }).bluetooth !== "undefined";
}

// Web Bluetooth types are part of the experimental DOM spec; @types/dom
// doesn't include them by default. We declare opaque any-typed shims so
// type-check passes while runtime usage stays unchanged.
declare global {
  type BluetoothDevice = any;
  type Bluetooth = any;
  type BluetoothRemoteGATTCharacteristic = any;
}

export interface VbtConnection {
  device: BluetoothDevice;
  disconnect: () => Promise<void>;
}

// Best-effort decoder. Each vendor packs payload differently; for the
// pragmatic skeleton we treat any 4-byte little-endian float on a notify
// characteristic as the m/s value. Vendor-specific decoders can be added
// later; the connection handler exposes `raw` so a future decoder can
// reinterpret without touching pairing code.
function decodeVelocity(value: DataView): number | null {
  if (value.byteLength < 4) return null;
  try {
    const v = value.getFloat32(0, true);
    if (!Number.isFinite(v) || v <= 0 || v > 4) return null;
    return v;
  } catch {
    return null;
  }
}

export async function requestVbtDevice(onSample: VbtSampleHandler): Promise<VbtConnection | null> {
  if (!isWebBluetoothSupported()) {
    return null;
  }
  // The Bluetooth global is non-standard so we narrow at runtime.
  const bt = (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth!;
  let device: BluetoothDevice;
  try {
    device = await bt.requestDevice({
      filters: [
        { services: [CSC_SERVICE] },
        { services: [VBT_VENDOR_SERVICE] },
      ],
      optionalServices: [CSC_SERVICE, VBT_VENDOR_SERVICE],
    });
  } catch {
    // User cancelled the chooser, or no devices found.
    return null;
  }
  const server = await device.gatt?.connect();
  if (!server) return null;
  // Try CSC first, then vendor fallback. We attach the listener to ANY
  // notify characteristic we find — sensors typically publish exactly
  // one stream per session.
  const services = await server.getPrimaryServices();
  for (const svc of services) {
    const chars = await svc.getCharacteristics();
    for (const ch of chars) {
      if (!ch.properties.notify) continue;
      try {
        await ch.startNotifications();
        ch.addEventListener("characteristicvaluechanged", (ev: Event) => {
          const target = ev.target as BluetoothRemoteGATTCharacteristic;
          const v = decodeVelocity(target.value!);
          if (v == null) return;
          onSample({
            timestampMs: Date.now(),
            velocityMps: v,
            source: "ble",
            raw: target.value,
          });
        });
      } catch {
        // Try next characteristic.
      }
    }
  }
  return {
    device,
    disconnect: async () => {
      try {
        device.gatt?.disconnect();
      } catch {
        /* ignore */
      }
    },
  };
}
