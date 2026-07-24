# Anti PDF Reader

Anti PDF Reader is a Windows desktop PDF reader built with Tauri, React, and PDF.js. The app focuses on reading and working with heavy scanned PDFs without rendering every page at once or exhausting RAM.

## Features

- Open local PDF files and keep a recent files list.
- Multi-tab reading, including a start screen tab for choosing recent or new files.
- Continuous, single-page, and two-page reading modes.
- Page thumbnails, outline, bookmarks, page jumping, zoom, rotation, and fullscreen.
- Text search for text PDFs, with OCR support for scanned pages.
- Snapshot tool with copy/save/OCR actions.
- Drawing, highlight, text annotations, undo/redo, and JSON annotation export.
- PDF editing helpers for deleting pages, inserting pages, adding headers/footers, and saving edited files.
- Windows file association helper for choosing Anti PDF Reader as the default PDF app.

## Heavy PDF Optimizations

The reader includes several safeguards for image-heavy scanned documents:

- A global PDF render queue limits concurrent page rendering.
- Continuous mode only renders visible pages and a small buffer around them.
- Thumbnail sidebar uses a virtual list and an LRU thumbnail cache instead of rendering every page.
- PDF page caches and canvases are released when pages leave the viewport.
- Desktop builds prefer Tauri asset URLs so PDF.js can read files without duplicating the whole PDF through IPC.
- Pages render to an offscreen canvas first, then swap into the visible canvas to avoid temporary black or white flashes.

## Requirements

- Windows 10/11 with WebView2.
- Node.js 20 or newer.
- Rust stable toolchain.
- Tauri CLI dependencies for Windows builds.

## Development

Install dependencies:

```bash
npm install
```

Run the web dev server:

```bash
npm run dev
```

Run the Tauri desktop app in development mode:

```bash
npm run tauri dev
```

Build the frontend only:

```bash
npm run build
```

Build the desktop release packages:

```bash
npm run tauri build
```

Release outputs are generated under:

```text
src-tauri/target/release/tauri-app.exe
src-tauri/target/release/bundle/nsis/
src-tauri/target/release/bundle/msi/
```

## Project Structure

```text
src/                 React application
src/components/      Reader UI, pages, sidebar, editing dialogs
src/hooks/           PDF and app state hooks
src/utils/           PDF.js setup, render queue, Tauri bridge, editing helpers
src-tauri/           Tauri/Rust desktop shell and commands
public/              PDF.js workers, WASM decoders, CMaps, fonts
```

## License

This project is licensed under the Apache License 2.0. See [LICENSE](LICENSE).
