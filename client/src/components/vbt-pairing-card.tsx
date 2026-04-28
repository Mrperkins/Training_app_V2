// Task #300 — VBT pairing card. Renders one of three states:
//   1. "Web Bluetooth not supported" — graceful fallback messaging,
//      points the athlete at the camera bar-speed mode.
//   2. "Not paired" — primary CTA to launch the chooser.
//   3. "Paired (deviceName)" — current MCV, disconnect button.
//
// All velocity samples received are forwarded to onSample so the parent
// (workout page) can call POST /api/workout/vbt/sample.

import { useCallback, useEffect, useState } from "react";
import { Bluetooth, BluetoothOff, Activity, Camera } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  isWebBluetoothSupported,
  requestVbtDevice,
  type VbtConnection,
  type VbtSample,
} from "@/lib/vbt-bluetooth";

interface VbtPairingCardProps {
  onSample?: (sample: VbtSample) => void;
  onCameraFallback?: () => void;
}

export function VbtPairingCard({ onSample, onCameraFallback }: VbtPairingCardProps) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [connection, setConnection] = useState<VbtConnection | null>(null);
  const [latestVelocity, setLatestVelocity] = useState<number | null>(null);
  const [pairing, setPairing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSupported(isWebBluetoothSupported());
  }, []);

  useEffect(() => {
    return () => {
      // On unmount, drop the BLE link so the device can be re-paired
      // from a different page.
      if (connection) connection.disconnect().catch(() => undefined);
    };
  }, [connection]);

  const handlePair = useCallback(async () => {
    setError(null);
    setPairing(true);
    try {
      const conn = await requestVbtDevice((sample) => {
        setLatestVelocity(sample.velocityMps);
        onSample?.(sample);
      });
      if (!conn) {
        setError("No sensor selected.");
      } else {
        setConnection(conn);
      }
    } catch (e: unknown) {
      setError((e as Error)?.message ?? "Pairing failed");
    } finally {
      setPairing(false);
    }
  }, [onSample]);

  const handleDisconnect = useCallback(async () => {
    if (connection) {
      await connection.disconnect();
      setConnection(null);
      setLatestVelocity(null);
    }
  }, [connection]);

  if (supported === null) return null;

  return (
    <Card data-testid="card-vbt-pairing">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          {connection ? <Bluetooth className="h-4 w-4 text-blue-500" /> : <BluetoothOff className="h-4 w-4 text-muted-foreground" />}
          Velocity Sensor
        </CardTitle>
        {connection && (
          <Badge variant="secondary" data-testid="badge-vbt-connected">
            Connected
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {!supported && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground" data-testid="text-vbt-unsupported">
              Web Bluetooth isn't available in this browser. Use the camera bar-speed mode instead — accuracy is ±10-15% but enough for relative velocity loss tracking.
            </p>
            {onCameraFallback && (
              <Button
                variant="outline"
                size="sm"
                onClick={onCameraFallback}
                data-testid="button-vbt-camera-fallback"
              >
                <Camera className="mr-2 h-4 w-4" />
                Use camera bar-speed
              </Button>
            )}
          </div>
        )}
        {supported && !connection && (
          <Button
            onClick={handlePair}
            disabled={pairing}
            size="sm"
            data-testid="button-vbt-pair"
          >
            <Bluetooth className="mr-2 h-4 w-4" />
            {pairing ? "Choose a sensor…" : "Pair velocity sensor"}
          </Button>
        )}
        {supported && connection && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground" data-testid="text-vbt-device-name">
                {connection.device.name ?? "Unknown sensor"}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDisconnect}
                data-testid="button-vbt-disconnect"
              >
                Disconnect
              </Button>
            </div>
            {latestVelocity != null && (
              <div className="flex items-baseline gap-2" data-testid="text-vbt-latest-velocity">
                <Activity className="h-4 w-4 text-blue-500" />
                <span className="text-2xl font-semibold tabular-nums">{latestVelocity.toFixed(2)}</span>
                <span className="text-xs text-muted-foreground">m/s MCV</span>
              </div>
            )}
          </div>
        )}
        {error && (
          <p className="text-xs text-destructive" data-testid="text-vbt-error">{error}</p>
        )}
      </CardContent>
    </Card>
  );
}
