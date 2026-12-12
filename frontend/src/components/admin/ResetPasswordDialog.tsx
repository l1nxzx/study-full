import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import * as adminApi from "@/api/admin";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useToast } from "@/hooks/useToast";
import { useT } from "@/i18n";

const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
function generatePassword(length = 14): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function ResetPasswordDialog({ user, onClose }: { user: Pick<adminApi.AdminUser, "id" | "email"> | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const t = useT();
  const a = t.account.admin;
  const reset = useMutation({
    mutationFn: () => adminApi.resetPassword(user!.id, password),
    onSuccess: () => {
      toast({ title: a.passwordChanged(user!.email), description: a.sessionsEnded });
      setPassword("");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      onClose();
    },
  });

  return (
    <Dialog open={user !== null} onOpenChange={(open) => !open && !reset.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{a.setNewPassword}</DialogTitle>
          <DialogDescription>{a.setNewPasswordDescription(user?.email ?? "")}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reset.mutate();
          }}
          className="space-y-4"
        >
          <Field label={a.newPassword} htmlFor="new-password" hint={a.atLeast8}>
            <div className="flex gap-2">
              <Input id="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} autoComplete="off" required />
              <Button type="button" variant="outline" onClick={() => setPassword(generatePassword())}>
                {a.generate}
              </Button>
            </div>
          </Field>
          <InlineError>{reset.error ? getErrorMessage(reset.error, a.couldNotChangePassword) : null}</InlineError>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={reset.isPending}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={reset.isPending || password.length < 8}>
              {reset.isPending ? t.common.saving : a.setPassword}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
