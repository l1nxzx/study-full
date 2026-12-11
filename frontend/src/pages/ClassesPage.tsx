import { Plus, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import * as api from "@/api/classGroups";
import { getErrorMessage } from "@/api/client";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { EmptyState, InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useClassAction, useMyClasses } from "@/hooks/useClassGroups";
import { useAuth } from "@/hooks/useAuth";
import { useT } from "@/i18n";
import { forgetClass, lastClass } from "@/lib/lastClass";

// Your classes. A class is a group of students, one of them its admin; it adds notes and tests
// shared with the class next to your own. Only accounts the site's admin allowed can create one.
export function ClassesPage() {
  const { data, isLoading } = useMyClasses();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const navigate = useNavigate();
  const t = useT();
  const c = t.account.classes;
  const create = useClassAction("new", (n: string) => api.createClass(n));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    create.mutate(name.trim(), {
      onSuccess: (cls) => {
        setCreating(false);
        setName("");
        if (cls) navigate(`/my-classes/${cls.id}?view=people`);
      },
    });
  }

  const classes = data?.classes ?? [];
  // The class you had open last opens again (its page has a back button to this list).
  const { user } = useAuth();
  const last = user ? lastClass(user.id) : null;
  if (last && data) {
    if (classes.some((x) => x.id === last.classId)) return <Navigate to={`/my-classes/${last.classId}${last.search}`} replace />;
    if (user) forgetClass(user.id);
  }
  const createButton = data?.canCreate ? (
    <Button onClick={() => setCreating(true)}>
      <Plus /> {c.newClass}
    </Button>
  ) : null;

  return (
    <Page>
      <PageHeader title={c.title} description={c.description} actions={classes.length > 0 ? createButton : null} />

      {isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {!isLoading && classes.length === 0 && (
        <EmptyState
          title={c.notInClass}
          description={
            data?.canCreate
              ? c.emptyCanCreate
              : c.emptyCannotCreate
          }
          action={createButton}
        />
      )}

      {classes.length > 0 && (
        <ul className="divide-y divide-rule border-y border-rule">
          {classes.map((cls) => (
            <li key={cls.id}>
              <Link to={`/my-classes/${cls.id}`} className="group flex items-center gap-3 py-3.5 transition-opacity active:opacity-60">
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-tint text-fg-muted">
                  <Users className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-medium text-fg group-hover:text-accent">{cls.name}</span>
                  <span className="block text-meta text-fg-muted">
                    {c.membersOf(cls.memberCount, cls.maxMembers)}{cls.role === "admin" ? c.youAdmin : ""}
                  </span>
                </span>
                {cls.suspended && <span className="shrink-0 text-meta text-bad">{c.suspended}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{c.newClass}</DialogTitle>
            <DialogDescription>
              {c.newClassDescription(35)}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={c.namePlaceholder} aria-label={c.nameLabel} maxLength={60} autoFocus />
            <InlineError>{create.error ? getErrorMessage(create.error, c.couldNotCreate) : null}</InlineError>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={!name.trim() || create.isPending}>
                {create.isPending ? t.common.creating : c.createClass}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
