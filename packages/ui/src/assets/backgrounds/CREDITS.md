# Style theme backgrounds and fonts

Every picture and font the style themes use, with where it came from and its license.

## Pictures

Real photographs from Wikimedia Commons, resized to 1920px wide and saved as WebP
(the copies stay under their original license). CC BY / CC BY-SA pictures need this
credit kept with the app; CC BY-SA copies stay under CC BY-SA.

| File | Author | Source | License |
| --- | --- | --- | --- |
| `frutiger-aero.webp` | kuhnmi | [Water Drops (29076462192).jpg](https://commons.wikimedia.org/wiki/File:Water_Drops_(29076462192).jpg) | CC BY 2.0 |
| `frutiger-aero-night.webp` | Jeremy Bishop tidesinourveins | [Jellyfish underwater view (Unsplash).jpg](https://commons.wikimedia.org/wiki/File:Jellyfish_underwater_view_(Unsplash).jpg) | CC0 |
| `cyberpunk-neon.webp` | yeowatzup | [Nathan Road, Hong Kong (5242187381).jpg](https://commons.wikimedia.org/wiki/File:Nathan_Road,_Hong_Kong_(5242187381).jpg) | CC BY 2.0 |
| `cyberpunk-amber.webp` | Romain Guy from San Francisco, USA | [Alone (16974639801).jpg](https://commons.wikimedia.org/wiki/File:Alone_(16974639801).jpg) | CC0 |
| `cyberpunk-ice.webp` | Vanessa Bumbeers vansbumbeers | [Night city traffic (Unsplash).jpg](https://commons.wikimedia.org/wiki/File:Night_city_traffic_(Unsplash).jpg) | CC0 |
| `cyberpunk-violet.webp` | Mike Kononov mikofilm | [Illuminated offices in Moscow (Unsplash).jpg](https://commons.wikimedia.org/wiki/File:Illuminated_offices_in_Moscow_(Unsplash).jpg) | CC0 |
| `vaporwave.webp` | Michael_Spencer from Perth, WA, Australia | [Palm tree against sunset sky (2153779515).jpg](https://commons.wikimedia.org/wiki/File:Palm_tree_against_sunset_sky_(2153779515).jpg) | CC BY 2.0 |
| `vaporwave-night.webp` | Unknown author | [Sky Clouds Atmosphere.jpg](https://commons.wikimedia.org/wiki/File:Sky_Clouds_Atmosphere.jpg) | CC0 |
| `liquid-glass.webp` | Hyunsu Kim | [Soap bubble.JPG](https://commons.wikimedia.org/wiki/File:Soap_bubble.JPG) | CC BY-SA 3.0 |
| `liquid-glass-night.webp` | Jeff Golenski jeffgolenski | [Park City night sky (Unsplash).jpg](https://commons.wikimedia.org/wiki/File:Park_City_night_sky_(Unsplash).jpg) | CC0 |
| `xp-luna.webp` | freestocks.org freestocks | [Suchawa farmland (Unsplash).jpg](https://commons.wikimedia.org/wiki/File:Suchawa_farmland_(Unsplash).jpg) | CC0 |

Terminal CRT draws its own background in CSS. Cyberpunk lays its glow and grid over
its photo in CSS (`theme/style/css/cyberpunk.css`). Luna XP only borrows the era's
colors and a field-and-sky photo; it ships no Microsoft artwork.

## Fonts

| Font | Used by | Source | License |
| --- | --- | --- | --- |
| JetBrains Mono (Nerd Font Mono build, `ui/src/assets/fonts/JetBrainsMonoNerdFontMono-Regular.woff2`) | Titles and labels in Cyberpunk and Terminal CRT, through `--font-family-mono` | Already bundled with the app; JetBrains Mono by JetBrains, patched by the Nerd Fonts project | SIL Open Font License 1.1 (icon glyphs added by Nerd Fonts keep their own permissive licenses) |

No font or picture is downloaded at runtime.
