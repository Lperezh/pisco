---
title: the store's first pages
---
The store's frontend has its home page, its catalogue, a page for each app and a check of your file
([cloud/apps/store](https://github.com/Yhozen/pisco/tree/main/cloud/apps/store)). It is not on the site yet.

- **Made at build time** from the catalogue's `index.json`: a page is whole with scripts off, and every number on it
  is the catalogue's. A fact the catalogue does not have is left out.
- **The search and the filters are in the address**, so a link shows the same apps.
- **An app runs in the page**, on the home page or on its own: a click puts the player in a frame, and nothing of the
  app is fetched before it. Stop and Start again wait until what the app saved is written.
- **When it cannot run** (no WebGPU, no player) the page says why, and shows the recording if the catalogue has one.
- **"Do you have the file?"** Drop an installer, a zip or a cartridge dump anywhere on the page: it is named by its
  fingerprint, or said to be another file with the same name, or not known. It is read in the tab, in pieces, and
  never sent. Tag's installer (58 MB) took 0.5 s and a file of 3.2 GB took 23 s, in Chrome on a Mac.
