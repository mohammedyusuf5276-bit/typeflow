# TypeFlow

TypeFlow is a helpful typing assistant and browser based typing practice app with timed tests, focused practice categories, live typing feedback, and progress analytics. It includes local practice content so you can use the typing experience without connecting a backend.

## Features

- Timed typing tests with preset and custom durations
- Word only, passage, and category based practice
- Programming study passages and Harvey Specter inspired communication passages
- Live words per minute, accuracy, errors, and finger placement guidance
- Results, typing history, and character level error analytics
- Daily challenge, practice generator, ranks, and theme choices
- Local storage fallback for saved attempts and preferences

## Run the app

Because TypeFlow uses JavaScript modules, open it through a local web server rather than opening `index.html` directly with a `file://` URL.

From the project folder, run one of these commands:

```bash
# Python 3
python -m http.server 8000
```

```bash
# Node.js, if the `serve` package is installed
npx serve .
```

Then open [http://localhost:8000](http://localhost:8000) (or the address printed by your server).

No frontend build step or package installation is required.

## Backend and saved data

The frontend can work with local practice content and locally stored attempts. Features that use the Python API—such as server backed analytics, passage generation, or disk based history—need the matching TypeFlow backend running as well. The backend health endpoint is `/api/health`.

By default, API requests use the same origin as the frontend. If the backend is hosted at a different base path, add it as the `api` query parameter, for example:

```text
http://localhost:8000/?api=http://localhost:5000
```

This repository contains the frontend (`index.html`, `css/`, `js/`, and `assets/`). It does not include the Python backend, so backend setup instructions and server dependencies must come from the backend project.

## Project structure

```text
index.html       Main app shell and views
css/             Base, dashboard, and responsive styles
js/              App controller, typing engine, practice, and analytics modules
assets/          TypeFlow logo and wordmark
```

## Browser support

Use a current version of Chrome, Edge, Firefox, or Safari. JavaScript and browser storage must be enabled. Some newer dialog and visual features may vary by browser.

## Data and privacy

When the API is unavailable, locally saved attempts and preferences are stored in the browser's local storage on that device. Clearing browser site data removes those local records. When connected to a backend, data handling depends on that backend deployment.
