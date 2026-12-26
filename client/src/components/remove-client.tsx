import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Ends coaching with one client. Their account and data stay theirs. */
export function RemoveClient({ clientId, name, onRemoved }: { clientId: string; name: string; onRemoved: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/coach/clients/${encodeURIComponent(clientId)}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/clients"] });
      toast({ title: `${name} is off your roster` });
      onRemoved();
    },
    onError: (e: Error) => { setOpen(false); toast({ title: "Couldn't remove them", description: e.message, variant: "destructive" }); },
  });
  return (
    <div style={{ padding: "8px 16px 120px", textAlign: "center" }}>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button variant="ghost" className="text-muted-foreground" data-testid="button-remove-client">Remove from roster</Button></DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {name}?</DialogTitle>
            <DialogDescription>You stop seeing their data right away and they keep their account, program and history. You can invite them again later.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Keep</Button>
            <Button variant="destructive" onClick={() => remove.mutate()} disabled={remove.isPending} data-testid="button-confirm-remove-client">{remove.isPending ? "Removing…" : "Remove"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
