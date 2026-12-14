// Style themes change how NYX looks — button shapes, glass, glow, scrollbars, fonts and the
// window background — never where anything is. Each one is a CSS file scoped under
// `html[data-nyx-style="<id>"]` (see style.css) plus, usually, its own color palette.

export type StyleMode = "light" | "dark"

export interface StyleTheme {
  id: string
  /** Modes the style is designed for; any other mode shows the first one. */
  modes: StyleMode[]
  /** Its own palette in ./palettes/<id>.json. False: the user's color theme stays. */
  palette: boolean
  /** Swatches for the picker card: background, panel, accent. */
  preview: [string, string, string]
}

export const NO_STYLE = "none"

export const STYLE_THEMES: StyleTheme[] = [
  { id: "frutiger-aero", modes: ["light", "dark"], palette: true, preview: ["#5ec8f2", "#ffffffcc", "#4cc417"] },
  { id: "cyberpunk-neon", modes: ["dark"], palette: true, preview: ["#07060d", "#120d1fcc", "#ff2bd6"] },
  { id: "cyberpunk-amber", modes: ["dark"], palette: true, preview: ["#0a0805", "#17110acc", "#ffb000"] },
  { id: "cyberpunk-ice", modes: ["dark"], palette: true, preview: ["#03080c", "#08141bcc", "#22e4ff"] },
  { id: "cyberpunk-violet", modes: ["dark"], palette: true, preview: ["#08061a", "#140f2ecc", "#8f5bff"] },
  { id: "vaporwave", modes: ["light", "dark"], palette: true, preview: ["#ff9ad5", "#fff4fbcc", "#25d6c4"] },
  { id: "liquid-glass", modes: ["light", "dark"], palette: false, preview: ["#9ab8d8", "#ffffff99", "#0a84ff"] },
  { id: "xp-luna", modes: ["light"], palette: true, preview: ["#3a8fd8", "#ece9d8", "#3c9b28"] },
  { id: "terminal-crt", modes: ["dark"], palette: true, preview: ["#020a03", "#041207cc", "#33ff66"] },
]

export function findStyle(id: string | null | undefined) {
  return STYLE_THEMES.find((style) => style.id === id)
}

/** The mode a style shows in: the user's mode when the style has it, otherwise its own. */
export function styleMode(style: StyleTheme | undefined, mode: StyleMode): StyleMode {
  if (!style || style.modes.includes(mode)) return mode

  return style.modes[0]
}
