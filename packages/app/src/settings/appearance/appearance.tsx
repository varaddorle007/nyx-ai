import { Component, createSignal, For, Show } from "solid-js"
import { Button } from "@opencode/ui/button"
import { Select } from "@opencode/ui/select"
import { TextInput } from "@opencode/ui/text-input"
import { findStyle, NO_STYLE, type StyleTheme } from "@opencode/ui/theme/style/registry"
import { useLanguage } from "@/runtime/i18n/language"
import { ExternalLink } from "@/runtime/platform/external-link"
import { SettingsList } from "@/settings/list"
import { SettingsRow } from "@/settings/row"
import { createAppearanceSettingsController, type AppearanceSettingsController } from "@/settings/general/controllers"
import "@/settings/settings.css"

const schemeOptions: ("system" | "light" | "dark")[] = ["system", "light", "dark"]

const fontSettings = {
  ui: {
    action: "settings-ui-font",
    title: "settings.general.row.uiFont.title",
    description: "settings.general.row.uiFont.description",
    font: "ui",
    input: "setUI",
  },
  code: {
    action: "settings-code-font",
    title: "settings.general.row.font.title",
    description: "settings.general.row.font.description",
    font: "code",
    input: "setCode",
  },
  terminal: {
    action: "settings-terminal-font",
    title: "settings.general.row.terminalFont.title",
    description: "settings.general.row.terminalFont.description",
    font: "terminal",
    input: "setTerminal",
  },
} as const

const styleNames = {
  [NO_STYLE]: "settings.appearance.style.none",
  "frutiger-aero": "settings.appearance.style.frutiger-aero",
  "cyberpunk-neon": "settings.appearance.style.cyberpunk-neon",
  "cyberpunk-amber": "settings.appearance.style.cyberpunk-amber",
  "cyberpunk-ice": "settings.appearance.style.cyberpunk-ice",
  "cyberpunk-violet": "settings.appearance.style.cyberpunk-violet",
  vaporwave: "settings.appearance.style.vaporwave",
  "liquid-glass": "settings.appearance.style.liquid-glass",
  "xp-luna": "settings.appearance.style.xp-luna",
  "terminal-crt": "settings.appearance.style.terminal-crt",
} as const

const modeNames = {
  both: "settings.appearance.style.mode.both",
  light: "settings.appearance.style.mode.light",
  dark: "settings.appearance.style.mode.dark",
} as const

/** "None" keeps today's look: its card shows the current colors. */
const noStyle: StyleTheme = {
  id: NO_STYLE,
  modes: ["light", "dark"],
  palette: false,
  preview: ["var(--v2-background-bg-deep)", "var(--v2-background-bg-base)", "var(--v2-background-bg-accent)"],
}

const StylePicker: Component<{ appearance: AppearanceSettingsController }> = (props) => {
  const language = useLanguage()
  const [url, setUrl] = createSignal("")
  const active = () => findStyle(props.appearance.style.current())

  return (
    <div class="settings-section">
      <h3 class="settings-section-title">{language.t("settings.appearance.section.style")}</h3>
      <SettingsList>
        <div data-component="nyx-style-picker">
          <div data-slot="settings-row-copy">
            <div data-slot="settings-row-title">{language.t("settings.appearance.row.style.title")}</div>
            <div data-slot="settings-row-description">{language.t("settings.appearance.row.style.description")}</div>
          </div>
          <div
            data-slot="nyx-style-grid"
            role="radiogroup"
            aria-label={language.t("settings.appearance.row.style.title")}
          >
            <For each={[noStyle, ...props.appearance.style.options()]}>
              {(style) => (
                <button
                  type="button"
                  role="radio"
                  data-slot="nyx-style-card"
                  data-action={`settings-style-${style.id}`}
                  aria-checked={props.appearance.style.current() === style.id}
                  onClick={() => props.appearance.style.select(style.id)}
                >
                  <span
                    data-slot="nyx-style-swatch"
                    style={{
                      "--swatch-back": style.preview[0],
                      "--swatch-panel": style.preview[1],
                      "--swatch-accent": style.preview[2],
                    }}
                  >
                    <span data-slot="nyx-style-swatch-panel" />
                    <span data-slot="nyx-style-swatch-button" />
                  </span>
                  <span data-slot="nyx-style-name">{language.t(styleNames[style.id as keyof typeof styleNames])}</span>
                  <span data-slot="nyx-style-mode">
                    {language.t(modeNames[style.modes.length > 1 ? "both" : style.modes[0]])}
                  </span>
                </button>
              )}
            </For>
          </div>
          <Show when={active()?.palette}>
            <div data-slot="settings-row-description">{language.t("settings.appearance.style.colors")}</div>
          </Show>
        </div>

        <Show when={active() && props.appearance.backdrop.available()}>
          <SettingsRow
            title={language.t("settings.appearance.row.background.title")}
            description={language.t("settings.appearance.row.background.description")}
          >
            <div data-slot="nyx-background-controls">
              <div data-slot="nyx-background-actions">
                <Button
                  data-action="settings-background-choose"
                  onClick={() => void props.appearance.backdrop.choose()}
                >
                  {language.t("settings.appearance.row.background.choose")}
                </Button>
                <Button
                  data-action="settings-background-reset"
                  variant="ghost"
                  onClick={() => props.appearance.backdrop.reset()}
                >
                  {language.t("settings.appearance.row.background.reset")}
                </Button>
              </div>
              <form
                data-slot="nyx-background-actions"
                onSubmit={(event) => {
                  event.preventDefault()

                  if (!url().trim()) return
                  void props.appearance.backdrop.useUrl(url()).then(() => setUrl(""))
                }}
              >
                <TextInput
                  data-action="settings-background-url"
                  type="url"
                  appearance="base"
                  value={url()}
                  onInput={(event) => setUrl(event.currentTarget.value)}
                  placeholder={language.t("settings.appearance.row.background.url")}
                  aria-label={language.t("settings.appearance.row.background.url")}
                  spellcheck={false}
                  autocomplete="off"
                />
                <Button type="submit" data-action="settings-background-use-url" disabled={!url().trim()}>
                  {language.t("settings.appearance.row.background.useUrl")}
                </Button>
              </form>
            </div>
          </SettingsRow>
        </Show>

        <Show when={active()}>
          <SettingsRow
            title={language.t("settings.appearance.row.dim.title")}
            description={language.t("settings.appearance.row.dim.description")}
          >
            <input
              data-slot="nyx-range"
              data-action="settings-background-dim"
              type="range"
              min="0"
              max="0.8"
              step="0.05"
              value={props.appearance.backdrop.value().dim}
              aria-label={language.t("settings.appearance.row.dim.title")}
              onInput={(event) => props.appearance.backdrop.setDim(event.currentTarget.valueAsNumber)}
            />
          </SettingsRow>
          <SettingsRow
            title={language.t("settings.appearance.row.blur.title")}
            description={language.t("settings.appearance.row.blur.description")}
          >
            <input
              data-slot="nyx-range"
              data-action="settings-background-blur"
              type="range"
              min="0"
              max="24"
              step="1"
              value={props.appearance.backdrop.value().blur}
              aria-label={language.t("settings.appearance.row.blur.title")}
              onInput={(event) => props.appearance.backdrop.setBlur(event.currentTarget.valueAsNumber)}
            />
          </SettingsRow>
        </Show>
      </SettingsList>
    </div>
  )
}

const FontSetting: Component<{
  kind: "ui" | "code" | "terminal"
  fonts: AppearanceSettingsController["fonts"]
}> = (props) => {
  const language = useLanguage()
  const config = () => fontSettings[props.kind]

  return (
    <SettingsRow title={language.t(config().title)} description={language.t(config().description)}>
      <div class="w-full sm:w-[220px]">
        <TextInput
          data-action={config().action}
          type="text"
          appearance="base"
          value={props.fonts[config().font]().value}
          onInput={(event) => props.fonts[config().input](event.currentTarget.value)}
          placeholder={props.fonts[config().font]().placeholder}
          spellcheck={false}
          autocorrect="off"
          autocomplete="off"
          autocapitalize="off"
          aria-label={language.t(config().title)}
          style={{ "font-family": props.fonts[config().font]().family }}
        />
      </div>
    </SettingsRow>
  )
}

export const SettingsAppearance: Component = () => {
  const language = useLanguage()
  const appearance = createAppearanceSettingsController()

  return (
    <>
      <div class="settings-tab-header">
        <div class="settings-tab-header-row">
          <div class="flex flex-col gap-1">
            <h2 class="settings-tab-title">{language.t("settings.general.section.appearance")}</h2>
            <span class="text-11-regular text-v2-text-text-muted">{language.t("settings.appearance.description")}</span>
          </div>
        </div>
      </div>

      <div class="settings-tab-body">
        <div class="settings-section">
          <SettingsList>
            <SettingsRow
              title={language.t("settings.general.row.colorScheme.title")}
              description={language.t("settings.general.row.colorScheme.description")}
            >
              <Select
                data-action="settings-color-scheme"
                options={schemeOptions}
                current={schemeOptions.find((option) => option === appearance.scheme.current())}
                placement="bottom-end"
                gutter={6}
                label={(option) => {
                  if (option === "system") return language.t("theme.scheme.system")

                  if (option === "light") return language.t("theme.scheme.light")

                  return language.t("theme.scheme.dark")
                }}
                onSelect={(option) => option && appearance.scheme.select(option)}
              />
            </SettingsRow>

            <SettingsRow
              title={language.t("settings.general.row.theme.title")}
              description={
                <>
                  {language.t("settings.general.row.theme.description")}{" "}
                  <ExternalLink class="settings-link" href="https://opencode.ai/docs/themes/">
                    {language.t("common.learnMore")}
                  </ExternalLink>
                </>
              }
            >
              <Select
                data-action="settings-theme"
                options={appearance.theme.options()}
                current={appearance.theme.current()}
                placement="bottom-end"
                gutter={6}
                value={(option) => option.id}
                label={(option) => option.name}
                onSelect={appearance.theme.select}
              />
            </SettingsRow>

            <FontSetting kind="ui" fonts={appearance.fonts} />
            <FontSetting kind="code" fonts={appearance.fonts} />
            <FontSetting kind="terminal" fonts={appearance.fonts} />
          </SettingsList>
        </div>

        <StylePicker appearance={appearance} />
      </div>
    </>
  )
}
