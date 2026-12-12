import { type FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import * as authApi from "@/api/auth";
import { getErrorMessage } from "@/api/client";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { tr, useT } from "@/i18n";
import { todayISO } from "@/lib/date";

// Your own data (GDPR articles 15, 17 and 20): download all of it, or delete the account with it.
export function YourDataSection() {
  const { user, logout } = useAuth();
  const t = useT();
  const l = t.legal;
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function download() {
    setDownloading(true);
    setDownloadError(null);
    try {
      const blob = await authApi.exportData();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `study-data-${todayISO()}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setDownloadError(getErrorMessage(err, tr().legal.downloadFailed));
    } finally {
      setDownloading(false);
    }
  }

  async function remove(e: FormEvent) {
    e.preventDefault();
    setDeleting(true);
    setDeleteError(null);
    try {
      await authApi.deleteAccount(password);
      setConfirmOpen(false);
      logout();
    } catch (err) {
      setDeleteError(getErrorMessage(err, tr().legal.deleteFailed));
      setDeleting(false);
    }
  }

  return (
    <SettingsSection
      title={l.data}
      description={
        <>
          {l.dataDescription}{" "}
          <Link to="/privacy" className="text-accent underline-offset-4 hover:underline">
            {l.privacy}
          </Link>
          {" · "}
          <Link to="/terms" className="text-accent underline-offset-4 hover:underline">
            {l.terms}
          </Link>
        </>
      }
    >
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={download} disabled={downloading}>
          {downloading ? l.downloading : l.download}
        </Button>
        {user?.role !== "superadmin" && (
          <Button
            variant="destructive"
            onClick={() => {
              setPassword("");
              setDeleteError(null);
              setConfirmOpen(true);
            }}
          >
            {l.deleteAccount}
          </Button>
        )}
      </div>
      {downloadError && <InlineError className="mt-3">{downloadError}</InlineError>}

      <Dialog open={confirmOpen} onOpenChange={(open) => !deleting && setConfirmOpen(open)}>
        <DialogContent>
          <form onSubmit={remove} className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>{l.deleteTitle}</DialogTitle>
              <DialogDescription>{l.deleteBody}</DialogDescription>
            </DialogHeader>
            <Field label={l.deletePassword} htmlFor="delete-password">
              <Input id="delete-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            {deleteError && <InlineError>{deleteError}</InlineError>}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setConfirmOpen(false)} disabled={deleting}>
                {l.cancel}
              </Button>
              <Button type="submit" variant="destructive" disabled={deleting || !password}>
                {deleting ? l.deleting : l.deleteConfirm}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SettingsSection>
  );
}
