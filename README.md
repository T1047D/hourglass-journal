# Hourglass — Visual Journal

A mobile-friendly, static 24-hour activity journal built with HTML, CSS and vanilla JavaScript.

## Features
- 24 hourly boxes for each day.
- Add one or multiple activities to an hour, with notes, colors and minutes.
- Custom activity names and colors.
- Monthly color-only calendar: each date contains 24 tiny hour segments. Tap a date to open its daily journal.
- Yearly overview: all 12 months displayed as mini calendars. Tap a month to open its monthly overview.
- Activity time totals for day and month.
- Saves data in the browser using LocalStorage. No account, backend, API key or paid service required.

## Publish on GitHub Pages
1. Extract this ZIP file.
2. Open your GitHub repository.
3. Upload `index.html`, `style.css`, `app.js`, and `README.md` to the repository root.
4. Go to **Settings → Pages**.
5. Under **Build and deployment**, choose **Deploy from a branch**.
6. Select **main** and **/(root)**, then Save.
7. Wait for GitHub Pages to publish your site.

## Important data note
This first version stores journal entries only in the browser/device where they are created. Clearing browser data can erase the journal. Use the same browser and device, and export/backup is not included yet. A cloud-sync version can be added later with Firebase.
