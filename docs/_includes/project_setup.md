## Create the JavaScript project

Shared setup for the {doc}`nad` and {doc}`sld` tutorials (same package: `@powsybl/network-viewer-core`).

```bash
npm init -y
```

```bash
npm install @powsybl/network-viewer-core
npm install -D vite
```

```text
nad-sld-viewers-app/
├── public/
│   └── diagrams/
│       ├── network.svg
│       └── network_metadata.json
├── main.js
├── index.html
└── package.json
```

Add a start script in `package.json`:

```json
{
  "scripts": {
    "start": "vite",
    "dev": "vite"
  }
}
```

### Add diagram files

Put your diagram assets under `public/diagrams/` (Vite serves `public/` at `/`):

```text
public/
  diagrams/
    network.svg
    network_metadata.json
```

### HTML page

Create `index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>NAD viewer example</title>

    <!-- Style: demo CSS, pin a release tag (not a npm export) -->
    <!-- zoom.css -->
    <link
      rel="stylesheet"
      href="https://cdn.jsdelivr.net/gh/powsybl/powsybl-network-viewer@v3.8.0/demo/src/zoom.css" crossorigin="anonymous"
    />
    <!-- style.css -->
    <link
      rel="stylesheet"
      href="https://cdn.jsdelivr.net/gh/powsybl/powsybl-network-viewer@v3.8.0/demo/src/style.css" crossorigin="anonymous"
    />
  </head>
  <body>
    <!-- viewers container here -->
    <script type="module" src="main.js"></script>
  </body>
</html>
```

```{note}
These stylesheets come from the repository **demo** folder, not from
`@powsybl/network-viewer-core`. Prefer a pinned tag (`@v3.8.0`) over `@main`.
For production, copy the CSS you need into your app.
```
