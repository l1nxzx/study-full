import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getErrorMessage } from "@/api/client";
import * as testsApi from "@/api/tests";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { useToast } from "@/hooks/useToast";
import { useT } from "@/i18n";
import { clearBackup } from "@/lib/testAttemptBackup";

// Cancels a try that's still open (started by accident, say) or deletes a finished one, after
// asking. Either way the try is gone: its answers, its grade, and its place in the statistics.
// Returns the menu label, a function to ask, and the dialog to render.
export function useRemoveAttempt(attempt: Pick<testsApi.TestAttemptSummary, "id" | "status"> | undefined, onRemoved?: () => void) {
  const t = useT();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [confirm, setConfirm] = useState(false);
  const open = attempt?.status === "in_progress";
  const remove = useMutation({ mutationFn: (id: string) => testsApi.deleteAttempt(id) });

  function confirmRemove() {
    if (!attempt) return;
    remove
      .mutateAsync(attempt.id)
      .then(() => {
        clearBackup(attempt.id);
        setConfirm(false);
        // The try's own cached copy is left alone: clearing it here would make the try page (still
        // on screen until it navigates away) redirect to the Tests list instead of the test.
        queryClient.invalidateQueries({ queryKey: ["tests"] });
        queryClient.invalidateQueries({ queryKey: ["stats"] });
        // Leave a moment later: the dialog's history entry is removed on close (closeOnBack), and
        // that must happen before the navigation, or it would undo it.
        window.setTimeout(() => onRemoved?.(), 100);
      })
      .catch((err) => {
        setConfirm(false);
        toast({ title: open ? t.tests.removeTry.cancelError : t.tests.removeTry.deleteError, description: getErrorMessage(err, t.tests.removeTry.tryAgain), variant: "destructive" });
      });
  }

  return {
    // A try that's being graded right now can't be removed until grading finishes.
    available: Boolean(attempt) && attempt?.status !== "grading",
    label: open ? t.tests.removeTry.cancelLabel : t.tests.removeTry.deleteLabel,
    ask: () => setConfirm(true),
    dialog: (
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={open ? t.tests.removeTry.cancelTitle : t.tests.removeTry.deleteTitle}
        description={
          open
            ? t.tests.removeTry.cancelDescription
            : t.tests.removeTry.deleteDescription
        }
        confirmLabel={open ? t.tests.removeTry.discard : t.tests.removeTry.deleteConfirm}
        cancelLabel={open ? t.tests.removeTry.keep : t.common.cancel}
        onConfirm={confirmRemove}
        isLoading={remove.isPending}
      />
    ),
  };
}
