---
title: Continue anywhere: open the file and go on
---
A machine's state file is now something a person can carry. The page's panel says what the file is (app, image, size,
its snapshots as a tree) and what this run did, takes a file dropped on the page after saying what it is, and makes a
link, with its QR code, that opened in another browser fetches the file and goes on from the same snapshot. In a
terminal, `pisco run <image> --state <file>` goes on from it and `pisco state <file>` lists its snapshots.

- **A tree of snapshots**: each snapshot's parent is the one its run went on from, so going back and taking another
  makes a branch; a run that boots starts a new root.
- **Checked end to end**: `tests/run.sh continue` boots Linux in headless Chrome, snapshots a shell, goes on from OPFS
  after Chrome starts again, goes on in Node from the pushed file, and back in the page from Node's snapshot.
- **What a deployment needs**: a static host with HTTPS for the page and the image, and a store for state files
  (signed URLs, or Turso's cloud). A phone reaches the link only over HTTPS: shared memory needs a secure context.

Still missing: a real store behind the share link (the development server stands in for it), and the link checked on
a phone.
