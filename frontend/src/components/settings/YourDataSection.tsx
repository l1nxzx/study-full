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
import { formatDateLong, todayISO } from "@/lib/date";
import { useToast } from "@/hooks/useToast";

// Your own data (GDPR articles 15, 17 and 20): download all of it, or delete the account with it.
export function YourDataSection() {
  const { user, logout } = useAuth();
  const t = useT();
  const l = t.legal;
  const { toast } = useToast();
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadPassword, setDownloadPassword] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function download(e: FormEvent) {
    e.preventDefault();
    setDownloading(true);
    setDownloadError(null);
    try {
      const blob = await authApi.exportData(downloadPassword);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `study-data-${todayISO()}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setDownloadOpen(false);
      setDownloadPassword("");
    } catch (err) {
      // The answer is a file, so an error arrives as one: read its message from it.
      let message = getErrorMessage(err, tr().legal.downloadFailed);
      const data = (err as { response?: { data?: unknown } }).response?.data;
      if (data instanceof Blob) {
        try {
          message = (JSON.parse(await data.text()) as { error?: { message?: string } }).error?.message ?? message;
        } catch {
          // not JSON
        }
      }
      setDownloadError(message);
    } finally {
      setDownloading(false);
    }
  }

  async function remove(e: FormEvent) {
    e.preventDefault();
    setDeleting(true);
    setDeleteError(null);
    try {
      const { purgeAt } = await authApi.deleteAccount(password);
      setConfirmOpen(false);
      toast({ title: tr().legal.deletedTitle, description: tr().legal.deletedText(formatDateLong(purgeAt.slice(0, 10))) });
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
          {" · "}
          <Link to="/support" className="text-accent underline-offset-4 hover:underline">
            {t.support.link}
          </Link>
        </>
      }
    >
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => {
            setDownloadError(null);
            setDownloadPassword("");
            setDownloadOpen(true);
          }}
        >
          {l.download}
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

      <Dialog open={downloadOpen} onOpenChange={(open) => !downloading && setDownloadOpen(open)}>
        <DialogContent>
          <form onSubmit={download} className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>{l.download}</DialogTitle>
              <DialogDescription>{l.downloadBody}</DialogDescription>
            </DialogHeader>
            <Field label={l.deletePassword} htmlFor="export-password">
              <Input id="export-password" type="password" autoComplete="current-password" required value={downloadPassword} onChange={(e) => setDownloadPassword(e.target.value)} />
            </Field>
            {downloadError && <InlineError>{downloadError}</InlineError>}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setDownloadOpen(false)} disabled={downloading}>
                {l.cancel}
              </Button>
              <Button type="submit" disabled={downloading || !downloadPassword}>
                {downloading ? l.downloading : l.downloadConfirm}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
