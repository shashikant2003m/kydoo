<div align="center">

<img src="docs/banner.png" alt="Kydoo screens" width="100%">

# Kydoo

**Create. Plan. Keep it tidy.**

A simple, friendly space for notes, drawing, files and study time on Windows.

![Platform](https://img.shields.io/badge/Windows-10%20%7C%2011-7c5ce0)
![Electron](https://img.shields.io/badge/Electron-React-a855f7)
![License](https://img.shields.io/badge/License-MIT-22c55e)

</div>

> **Microsoft Store:** submitted, awaiting certification.

## Features

- 📝 **Notes and boards**: checklists, due dates and To do / Doing / Done columns
- 🗂️ **Desktop space**: arrange files and folders, with a Recycle Bin
- 🎨 **Drawing board**: pens, shapes, text, mirror drawing and PNG export
- ⏱️ **Time tools**: watch faces, stopwatch, timer and reminders
- 🔒 **Private**: no account, no ads, your data stays on your computer

## Screenshots

| Notes | Files |
|---|---|
| ![Notes board](docs/notes.png) | ![Files desktop view](docs/files.png) |
| **Dashboard** | **Drawing** |
| ![Dashboard](docs/dashboard.png) | ![Drawing board](docs/drawing.png) |
| **Watch faces** | **Full-screen clock** |
| ![Watch faces](docs/watch-faces.png) | ![Neon clock](docs/clock.png) |

## Run from source

Needs [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/shashikant2003m/kydoo.git
cd kydoo
npm ci
npm run dev
```

## Build

| Command | Output |
|---|---|
| `npm run dist` | Windows installer (`.exe`) in `release/` |
| `npm run store` | Microsoft Store package (`.appx`) in `release/` |

## Built with

Electron · React · Vite

## Contributing

Found a bug or have an idea? [Open an issue](https://github.com/shashikant2003m/kydoo/issues).

[Privacy policy](PRIVACY.md) · [MIT License](LICENSE)

Made by [Shashikant Kumar](https://github.com/shashikant2003m)
