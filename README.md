# My Diary

A simple personal diary / journal web app.

## Features
- Register & log in (passwords hashed with bcrypt)
- Create, view, edit, and delete diary entries
- Log out
- All data stored in local JSON files (`data/users.json`, `data/entries.json`) — no database needed

## Requirements
- [Node.js](https://nodejs.org) version 16 or higher

## Setup & run

```bash
# 1. Install dependencies
npm install

# 2. Start the server
npm start
```

Then open **http://localhost:3000** in your browser.

## How it works
- `server.js` — Express backend. Handles register/login/logout (session-based) and the entry CRUD API (`/api/entries`).
- `data/users.json` — stores registered users (passwords are hashed, never stored in plain text).
- `data/entries.json` — stores all diary entries, each tied to a `userId`.
- `public/` — the frontend: `index.html`, `style.css`, `app.js`. Plain HTML/CSS/JavaScript, no build step required.

## Notes
- Each user only sees their own entries.
- Restarting the server keeps your data, since it's saved to the JSON files on disk.
- To reset all data, stop the server and empty `data/users.json` and `data/entries.json` back to `[]`.
- To deploy, host it anywhere that runs Node.js (Render, Railway, a VPS, etc.) and run `npm install && npm start`.
