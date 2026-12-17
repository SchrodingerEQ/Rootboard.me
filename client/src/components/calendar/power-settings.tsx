import { useEffect, useState } from "react";
import { Power, RotateCw } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { POWER_COPY, POWER_GIVE_UP_MS, requestPower } from "@/lib/power";
import type { PowerAction } from "@shared/system-power";

const ACTIONS = [
  ["restart", RotateCw],
  ["power-off", Power],
] as const;

/**
 * Settings → System → Power (decision 0030): Restart and Turn off, each
 * behind a confirmation, so a kiosk no longer has to be unplugged while it is
 * running. The kiosk refuses when it lacks the permission step of the install
 * guide or an update is being installed, and its sentence is shown as is.
 */
export function PowerSettings() {
  const [confirming, setConfirming] = useState<PowerAction | null>(null);
  const [phase, setPhase] = useState<"idle" | "asking" | "started">("idle");
  const { toast } = useToast();

  // The kiosk said it had started but this page is still running: it did not happen.
  useEffect(() => {
    if (phase !== "started" || !confirming) return;
    const stillOn = POWER_COPY[confirming].stillOn;
    const timer = setTimeout(() => {
      setPhase("idle");
      setConfirming(null);
      toast({ title: stillOn, description: "Try again, or unplug it.", variant: "destructive" });
    }, POWER_GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [phase, confirming, toast]);

  const confirm = async (action: PowerAction) => {
    setPhase("asking");
    const result = await requestPower(action);
    if (result.started) {
      setPhase("started");
      return;
    }
    setPhase("idle");
    setConfirming(null);
    toast({ title: `Couldn't ${action === "restart" ? "restart" : "turn off"}`, description: result.message, variant: "destructive" });
  };

  const copy = confirming ? POWER_COPY[confirming] : null;
  const busy = phase !== "idle";

  return (
    <div className="space-y-1.5" data-testid="settings-power">
      <Label className="text-sm font-medium">Power</Label>
      <div className="flex gap-2">
        {ACTIONS.map(([action, Icon]) => (
          <Button
            key={action}
            variant="outline"
            size="sm"
            className="flex-1 h-11"
            onClick={() => setConfirming(action)}
            data-testid={`settings-power-${action}`}
          >
            <Icon className="h-4 w-4 mr-2" />
            {POWER_COPY[action].button}
          </Button>
        ))}
      </div>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => { if (!open && !busy) setConfirming(null); }}>
        {copy && confirming && (
          <AlertDialogContent data-testid="power-confirm">
            <AlertDialogHeader>
              <AlertDialogTitle>{phase === "started" ? copy.working : copy.title}</AlertDialogTitle>
              <AlertDialogDescription>{copy.description}</AlertDialogDescription>
            </AlertDialogHeader>
            {phase !== "started" && (
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-rb-danger hover:bg-rb-danger-hover text-rb-on-color-ink"
                  disabled={busy}
                  onClick={(e) => { e.preventDefault(); void confirm(confirming); }}
                  data-testid="power-confirm-go"
                >
                  {busy ? copy.working : copy.button}
                </AlertDialogAction>
              </AlertDialogFooter>
            )}
          </AlertDialogContent>
        )}
      </AlertDialog>
    </div>
  );
}
