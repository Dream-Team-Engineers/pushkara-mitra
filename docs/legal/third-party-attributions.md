# Third-party attributions

Notices that must ship with the app. The Worker has no runtime dependencies. The new frontend build (not yet served; see ADR 0011) bundles Preact packages (MIT) and self-hosts the fonts below. The current public shell serves the same fonts.

| Component                                        | Licence     | Required notice                                                             | Where shipped              | Status       |
| ------------------------------------------------ | ----------- | --------------------------------------------------------------------------- | -------------------------- | ------------ |
| Inter (Latin), Playfair Display 700 (Latin)      | SIL OFL 1.1 | Licence texts beside the fonts (`Inter-OFL.txt`, `PlayfairDisplay-OFL.txt`) | `/fonts/` in the built app | NEEDS REVIEW |
| Noto Sans Telugu, Noto Sans Devanagari (subsets) | SIL OFL 1.1 | Licence texts beside the fonts                                              | `/fonts/` in the built app | NEEDS REVIEW |
| Preact, @preact/signals and related packages     | MIT         | Licence text in the bundle or a notices page (notices page not built yet)   | Bundled JavaScript         | NEEDS REVIEW |

Roboto was removed from the built app on 2026-12-11: the 10 Dec theme switched Latin text to Inter, so its files were never shown. The legacy public shell under `public/assets/fonts/` still carries its own copy.

Rule: when a runtime dependency, font, icon set or dataset is added, add its notice here in the same pull request and update [licence-register.md](licence-register.md).
