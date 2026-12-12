import { type FormEvent, useState } from "react";
import * as authApi from "@/api/auth";
import { getErrorMessage } from "@/api/client";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { AiAllowanceSection } from "@/components/settings/AiAllowanceSection";
import { RegularClassesCard } from "@/components/settings/RegularClassesCard";
import { ScheduleIntegrationCard } from "@/components/settings/ScheduleIntegrationCard";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { YourDataSection } from "@/components/settings/YourDataSection";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { useAuth } from "@/hooks/useAuth";
import { Link } from "react-router-dom";
import { useFullscreen } from "@/hooks/useFullscreen";
import { useTheme } from "@/hooks/useTheme";
import { usePreferences } from "@/hooks/usePreferences";
import { useUpdateProfile } from "@/hooks/useUpdateProfile";
import { READING_FONTS, UI_FONTS } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import type { ReadingFont, UiFont } from "@/types";
import { LOCALES, setLocale, tr, useLocale, useT, type Locale } from "@/i18n";

function ProfileNameForm({ initialName }: { initialName: string | null }) {
  const [name, setName] = useState(initialName ?? "");
  const [saved, setSaved] = useState(false);
  const updateProfile = useUpdateProfile();
  const t = useT();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    await updateProfile.mutateAsync(name.trim() || null);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-end gap-2">
      <Field label={t.account.settings.displayName} htmlFor="display-name" className="flex-1">
        <Input id="display-name" placeholder={t.account.settings.displayNamePlaceholder} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </Field>
      <Button type="submit" variant="outline" disabled={updateProfile.isPending}>
        {updateProfile.isPending ? t.common.saving : saved ? t.common.saved : t.common.save}
      </Button>
    </form>
  );
}

function FontSettings() {
  const { preferences, updatePreferences } = usePreferences();
  const reading = preferences.readingFont ?? "literata";
  const ui = preferences.uiFont ?? "instrument";
  const t = useT().account.settings;

  return (
    <SettingsSection
      title={t.fonts}
      description={t.fontsDescription}
    >
      <div className="space-y-6">
        <fieldset>
          <legend className="mb-2 text-[0.8125rem] font-medium text-fg-muted">{t.readingFont}</legend>
          <div role="radiogroup" aria-label={t.readingFont} className="divide-y divide-rule border-y border-rule">
            {(Object.keys(READING_FONTS) as ReadingFont[]).map((key) => {
              const font = READING_FONTS[key];
              const selected = reading === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => updatePreferences({ readingFont: key })}
                  className={cn("flex w-full items-start gap-3 px-2 py-3 text-left transition-colors", selected ? "bg-accent/[0.08]" : "hover:bg-tint/60")}
                >
                  <span
                    aria-hidden
                    className={cn("mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border", selected ? "border-accent-fill" : "border-rule-strong")}
                  >
                    {selected && <span className="size-2 rounded-full bg-accent-fill" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[1.0625rem] leading-snug text-fg" style={{ fontFamily: font.stack }}>
                      {t.fontSample(font.label)}
                    </span>
                    <span className="mt-0.5 block text-meta text-fg-faint">{font.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <div>
          <p className="mb-2 text-[0.8125rem] font-medium text-fg-muted">{t.interfaceFont}</p>
          <Segmented
            label={t.interfaceFont}
            value={ui}
            onChange={(v) => updatePreferences({ uiFont: v as UiFont })}
            options={(Object.keys(UI_FONTS) as UiFont[]).map((k) => ({ value: k, label: UI_FONTS[k].label }))}
          />
        </div>
      </div>
    </SettingsSection>
  );
}

function LanguageSettings() {
  const { updatePreferences } = usePreferences();
  const locale = useLocale();
  const t = useT();
  return (
    <SettingsSection title={t.common.language} description={t.common.languageDescription}>
      <Segmented
        label={t.common.language}
        value={locale}
        onChange={(v) => {
          setLocale(v as Locale, { remember: true });
          updatePreferences({ language: v as Locale });
        }}
        options={LOCALES.map((l) => ({ value: l, label: t.common.languageNames[l] }))}
      />
    </SettingsSection>
  );
}

function SidebarSettings() {
  const { preferences, updatePreferences } = usePreferences();
  const count = String(preferences.sidebarSubjectCount ?? 6);
  const t = useT();
  return (
    <SettingsSection
      title={t.account.settings.sidebar}
      description={t.account.settings.sidebarDescription}
    >
      <Segmented
        label={t.account.settings.subjectsShown}
        value={count}
        onChange={(v) => updatePreferences({ sidebarSubjectCount: Number(v) })}
        options={[
          { value: "4", label: "4" },
          { value: "6", label: "6" },
          { value: "8", label: "8" },
          { value: "12", label: "12" },
          { value: "0", label: t.common.all },
        ]}
      />
    </SettingsSection>
  );
}

// Notes classmates share with your classes or groups: listed with your own notes, or not.
function ClassNotesSettings() {
  const { preferences, updatePreferences } = usePreferences();
  const t = useT().account.settings;
  const hidden = preferences.hiddenClassNotes?.length ?? 0;
  return (
    <SettingsSection title={t.classNotes} description={t.classNotesDescription}>
      <Segmented
        label={t.classNotes}
        value={preferences.showClassNotes === false ? "off" : "on"}
        onChange={(v) => updatePreferences({ showClassNotes: v === "on" })}
        options={[
          { value: "on", label: t.classNotesShown },
          { value: "off", label: t.classNotesOff },
        ]}
      />
      {hidden > 0 && (
        <p className="mt-3 text-[0.8125rem] text-fg-muted">
          {t.classNotesHidden(hidden)}{" "}
          <button type="button" className="text-accent hover:underline" onClick={() => updatePreferences({ hiddenClassNotes: [] })}>
            {t.classNotesShowHidden}
          </button>
        </p>
      )}
    </SettingsSection>
  );
}

export function SettingsPage() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const fullscreen = useFullscreen();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [status, setStatus] = useState<{ type: "error" | "success"; message: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const t = useT();
  const s = t.account.settings;

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setStatus(null);
    setIsSubmitting(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setStatus({ type: "success", message: tr().account.settings.passwordUpdated });
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      setStatus({ type: "error", message: getErrorMessage(err, tr().account.settings.couldNotUpdatePassword) });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Page>
      <PageHeader title={s.title} className="mb-2 lg:mb-4" />

      <SettingsSection title={s.account} description={s.accountDescription(user?.email ?? "")}>
        {user && <ProfileNameForm initialName={user.name} />}
      </SettingsSection>

      <AiAllowanceSection />

      {user?.role === "superadmin" && (
        <SettingsSection title={s.admin} description={s.adminDescription}>
          <Button variant="outline" asChild>
            <Link to="/admin">{s.openAdmin}</Link>
          </Button>
        </SettingsSection>
      )}

      <SettingsSection title={s.appearance} description={s.appearanceDescription}>
        <div className="space-y-5">
        <Segmented
          label={s.theme}
          value={theme}
          onChange={setTheme}
          options={[
            { value: "dark", label: s.themeDark },
            { value: "light", label: s.themeLight },
            { value: "system", label: s.themeSystem },
          ]}
        />
          {fullscreen.supported && (
            <div>
              <Button variant="outline" onClick={fullscreen.toggle}>
                {fullscreen.isFull ? s.leaveFullScreen : s.fullScreen}
              </Button>
            </div>
          )}
        </div>
      </SettingsSection>

      <LanguageSettings />

      <FontSettings />

      <SidebarSettings />

      <ClassNotesSettings />

      <ScheduleIntegrationCard />

      <RegularClassesCard />

      <SettingsSection title={s.password} description={s.passwordDescription}>
        <form onSubmit={handleChangePassword} className="space-y-4">
          <Field label={s.currentPassword} htmlFor="current-password">
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </Field>
          <Field label={s.newPassword} htmlFor="new-password">
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </Field>
          {status?.type === "error" && <InlineError>{status.message}</InlineError>}
          {status?.type === "success" && <p className="text-sm text-ok">{status.message}</p>}
          <Button type="submit" variant="outline" disabled={isSubmitting}>
            {isSubmitting ? s.updating : s.updatePassword}
          </Button>
        </form>
      </SettingsSection>

      <YourDataSection />

      <SettingsSection title={s.logOut} description={s.logOutDescription}>
        <div>
          <Button variant="outline" onClick={logout}>
            {s.logOut}
          </Button>
        </div>
      </SettingsSection>
    </Page>
  );
}
