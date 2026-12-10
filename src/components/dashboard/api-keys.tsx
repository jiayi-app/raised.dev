import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CopyButton } from "@/components/code-block";
import { createApiKey, revokeApiKey } from "@/lib/backed.functions";
import { apiKeysQuery } from "@/lib/backed/queries";

export function ApiKeys() {
  const queryClient = useQueryClient();
  const { data: keys } = useSuspenseQuery(apiKeysQuery);
  const create = useServerFn(createApiKey);
  const revoke = useServerFn(revokeApiKey);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [newKey, setNewKey] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<{ id: string; name: string } | null>(null);

  const createMutation = useMutation({
    mutationFn: (keyName: string) => create({ data: keyName ? { name: keyName } : {} }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setNewKey(result.key);
      void queryClient.invalidateQueries({ queryKey: apiKeysQuery.queryKey });
    },
    onError: () => toast.error("Could not create the key. Try again."),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => revoke({ data: { id } }),
    onSuccess: () => {
      toast.success("Key revoked");
      setRevoking(null);
      void queryClient.invalidateQueries({ queryKey: apiKeysQuery.queryKey });
    },
    onError: () => toast.error("Could not revoke the key. Try again."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    createMutation.mutate(name.trim());
  }

  function closeCreate(open: boolean) {
    setCreateOpen(open);
    if (!open) {
      setName("");
      setNewKey(null);
    }
  }

  return (
    <section aria-labelledby="keys-heading" className="rounded-lg border border-border bg-background">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 id="keys-heading" className="text-subtitle">
            API keys
          </h2>
          <p className="text-muted-foreground">Keys are shown once. We only store a hash.</p>
        </div>
        <Button className="shrink-0" onClick={() => setCreateOpen(true)}>
          Create key
        </Button>
      </div>

      {keys.length === 0 ? (
        <p className="px-4 py-8 text-center text-muted-foreground">No keys yet. Create one to call the API.</p>
      ) : (
        <ul className="divide-y divide-border">
          {keys.map((key) => (
            <li key={key.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium">{key.name}</span>
                  {key.revoked_at ? (
                    <span className="shrink-0 rounded-md border border-border px-1.5 text-caption text-muted-foreground">
                      Revoked
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-caption text-muted-foreground">
                  <span className="font-mono">bk_...{key.last4}</span>
                  <span>Created {format(new Date(key.created_at), "MMM d, yyyy")}</span>
                  <span>
                    {key.last_used_at
                      ? `Last used ${formatDistanceToNow(new Date(key.last_used_at), { addSuffix: true })}`
                      : "Never used"}
                  </span>
                </div>
              </div>
              {key.revoked_at ? null : (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Revoke ${key.name}`}
                  onClick={() => setRevoking({ id: key.id, name: key.name })}
                >
                  Revoke
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={createOpen} onOpenChange={closeCreate}>
        <DialogContent>
          {newKey ? (
            <>
              <DialogHeader>
                <DialogTitle>Copy your API key</DialogTitle>
                <DialogDescription>
                  This is the only time the full key is shown. Store it somewhere safe.
                </DialogDescription>
              </DialogHeader>
              <div className="flex min-w-0 items-center gap-2 rounded-md border border-border bg-muted px-2.5 py-2">
                <code data-testid="new-api-key" className="min-w-0 flex-1 break-all font-mono text-caption">
                  {newKey}
                </code>
                <CopyButton value={newKey} label="Copy key" />
              </div>
              <DialogFooter>
                <Button onClick={() => closeCreate(false)}>Done</Button>
              </DialogFooter>
            </>
          ) : (
            <form onSubmit={submit} className="grid gap-4">
              <DialogHeader>
                <DialogTitle>Create API key</DialogTitle>
                <DialogDescription>Give the key a name so you can recognise it later.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-1.5">
                <Label htmlFor="key-name">Name (optional)</Label>
                <Input
                  id="key-name"
                  value={name}
                  maxLength={60}
                  placeholder="Production"
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => closeCreate(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Creating" : "Create key"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={revoking !== null} onOpenChange={(open) => (open ? null : setRevoking(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this key?</AlertDialogTitle>
            <AlertDialogDescription>
              Requests using "{revoking?.name}" will stop working immediately. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={revokeMutation.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (revoking) revokeMutation.mutate(revoking.id);
              }}
            >
              Revoke key
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
