import { Logo } from "@opencode/ui/logo"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { showToast } from "@/shell/notifications/toast"

export function SettingsAbout(_props: { active: boolean }) {
  const language = useLanguage()
  const platform = usePlatform()
  const dialog = useDialog()

  const showNotices = async () => {
    const loaded = await import("./notices/dialog").catch(() => undefined)
    if (!loaded) {
      showToast({ variant: "error", title: language.t("settings.about.notices.loadFailed") })
      return
    }
    void dialog.show(() => <loaded.default />)
  }

  return (
    <div class="settings-about-content">
      <Logo class="settings-about-nyx-logo" />
      <div class="settings-about-intro">
        <p>{language.t("desktop.menu.app")}</p>
        <p>
          {language.t("settings.about.version", {
            version: platform.version ?? language.t("settings.about.devVersion"),
          })}
        </p>
      </div>
      <div class="settings-about-details">
        <p>{language.t("settings.about.license")}</p>
        <p>
          <button type="button" class="settings-about-link" onClick={() => void showNotices()}>
            {language.t("settings.about.notices.title")}
          </button>
        </p>
      </div>
    </div>
  )
}
