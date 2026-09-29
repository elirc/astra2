# Assets and licenses

- Game terrain, buildings, vegetation, ships, water shaders, icons and building illustrations are original procedural geometry or SVG authored for this project. No stock image, paid asset pack or remote art service is required.
- Audio is generated locally with Web Audio oscillators and filtered noise. No external music recordings or sound libraries are used.
- **DM Sans** is bundled from Google Fonts under the SIL Open Font License 1.1. See `public/fonts/dmsans-OFL.txt` for the copyright and full license.
- **Libre Caslon Display** is bundled from Google Fonts under the SIL Open Font License 1.1. See `public/fonts/librecaslondisplay-OFL.txt` for the copyright and full license.
- `scripts/vendor-fonts.mjs` records the exact font source endpoints and downloads both licenses. The game itself uses the checked-in local files and makes no font-service requests.
- Three.js, Vite, TypeScript, Vitest and Playwright retain their respective package licenses in the installed dependencies. The package lock records the actual installed versions.
