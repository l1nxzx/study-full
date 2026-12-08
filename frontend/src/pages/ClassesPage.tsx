import { Plus, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { EmptyState, InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useClassAction, useMyClasses } from "@/hooks/useClassGroups";

// Your classes. A class is a group of students, one of them its admin; it adds notes and tests
// shared with the class next to your own. Only accounts the site's admin allowed can create one.
export function ClassesPage() {
  const { data, isLoading } = useMyClasses();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const navigate = useNavigate();
  const create = useClassAction("new", (n: string) => api.createClass(n));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    create.mutate(name.trim(), {
      onSuccess: (cls) => {
        setCreating(false);
        setName("");
        if (cls) navigate(`/my-classes/${cls.id}?tab=people`);
      },
    });
  }

  const classes = data?.classes ?? [];
  const createButton = data?.canCreate ? (
    <Button onClick={() => setCreating(true)}>
      <Plus /> New class
    </Button>
  ) : null;

  return (
    <Page>
      <PageHeader title="Classes" description="Notes and tests shared with your classmates. Your own notes and results stay private." actions={classes.length > 0 ? createButton : null} />

      {isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {!isLoading && classes.length === 0 && (
        <EmptyState
          title="You're not in a class"
          description={
            data?.canCreate
              ? "Create one and send its invite link to your classmates. They join with an account, or make one through the link."
              : "Ask a classmate who runs your class for its invite link, and open it to join."
          }
          action={createButton}
        />
      )}

      {classes.length > 0 && (
        <ul className="divide-y divide-rule border-y border-rule">
          {classes.map((c) => (
            <li key={c.id}>
              <Link to={`/my-classes/${c.id}`} className="group flex items-center gap-3 py-3.5 transition-opacity active:opacity-60">
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-tint text-fg-muted">
                  <Users className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-medium text-fg group-hover:text-accent">{c.name}</span>
                  <span className="block text-meta text-fg-muted">
                    {c.memberCount} of {c.maxMembers} people{c.role === "admin" ? " · you're the admin" : ""}
                  </span>
                </span>
                {c.suspended && <span className="shrink-0 text-meta text-bad">Suspended</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New class</DialogTitle>
            <DialogDescription>
              You'll be its admin: you get an invite link to send to your classmates. Up to {35} people, and the link can bring in new accounts, so
              share it only with your class.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 3.B Biology" aria-label="Class name" maxLength={60} autoFocus />
            <InlineError>{create.error ? getErrorMessage(create.error, "Couldn't create the class") : null}</InlineError>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim() || create.isPending}>
                {create.isPending ? "Creating..." : "Create class"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
