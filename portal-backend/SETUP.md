# Team portal setup

The portal lives at **cybersugarstudios.com/portal/**. Nothing on the main site links to it. Until you finish Part 1, it opens in **demo mode**: sample people and projects, saved only in the visitor's browser. (`/portal/?demo` opens the demo any time.)

- **Part 1: Sign-in and database.** Required, about 30 minutes, all in the Firebase console. No terminal.
- **Part 2: Upload to Drive.** Optional, about 15 minutes. Without it, people paste Drive links by hand.
- **Part 3: Email notifications.** Optional, about 20 minutes. Needs the pay-as-you-go plan, and is the only part that uses a terminal.

## Keeping APX safe

The portal gets its **own, new Firebase project**. Don't add it to the APX project. Two Firebase projects share nothing except your Google login and, if you choose, a billing account. Sign-in users, allowed domains, the database, security rules, functions, secrets, API keys, and the plan are all separate per project. Nothing you set up for the portal changes APX, as long as each step happens in the portal project.

Three habits keep it that way:

1. **Firebase console:** before each step, check the project name at the top left of the page. The address bar should read `console.firebase.google.com/project/YOUR-PORTAL-ID/…`.
2. **Google Cloud console** (Part 2 only): check the project picker at the top of the page. The address bar should end with `project=YOUR-PORTAL-ID`.
3. **Command line** (Part 3 only): only use the `npm run …` commands in this guide. They always target the project ID in `portal/js/config.js`. They show you that project's name and make you type its ID before anything runs, and they refuse `--project` and `--force`. Don't run plain `firebase deploy` in this folder.

The one step that could hurt APX is **Step 5 (pasting the rules)**: rules pasted into the APX project would replace APX's rules. Do it only when the top left of the console says **CyberSugar Team Portal**. Everything else either can't reach APX (the `npm run` commands) or only adds something you can delete again (a web app or a domain added in the wrong project).

Signing in to the portal in the same browser won't sign anyone out of APX: each Firebase project keeps its own sign-in.

## Before you start

- Your Google account. The one you use for APX is fine.
- Your local copy of this repository with the latest changes pulled. (For Part 3 only: [Node.js](https://nodejs.org) 22 or later.)
- A note to write down three values as you go: the **project ID**, the **project number**, and (for Part 2) two keys.

---

## Part 1: Sign-in and database

### Step 1. Create the portal's project

1. Go to [console.firebase.google.com](https://console.firebase.google.com). Your APX project is listed there. Leave it alone.
2. Click **Create a project** (it may say **Create a Firebase project** or **Add project**).
3. **Project name:** `CyberSugar Team Portal`.
4. Under the name, Firebase shows the **project ID** it will use, such as `cybersugar-team-portal`, sometimes with extra characters added. You can edit it. Check the spelling carefully: everyone sees it in the Google sign-in popup ("continue to *project-id*.firebaseapp.com"). Make sure it's clearly different from APX's ID. **Write it down: it can't be changed later.**
5. Click through the next screens:
   - AI assistance (Gemini): your choice. Off is fine.
   - Google Analytics: turn it **off**. The portal doesn't use it.
6. Click **Create project**. When it's ready, click **Continue**.

**Check:** the top left now says **CyberSugar Team Portal**, and the address bar contains your new project ID.

### Step 2. Register the portal as a web app

1. On the project's home page (**Project Overview**), click **Add app** (or the **`</>`** web icon).
2. **App nickname:** `Team portal`. Leave **Also set up Firebase Hosting** unchecked: GitHub Pages already hosts the site.
3. Click **Register app**. Firebase shows code with a block like this:

   ```js
   const firebaseConfig = {
     apiKey: "AIza…",
     authDomain: "cybersugar-team-portal.firebaseapp.com",
     projectId: "cybersugar-team-portal",
     storageBucket: "cybersugar-team-portal.firebasestorage.app",
     messagingSenderId: "1234567890",
     appId: "1:1234567890:web:abc123…"
   };
   ```

4. In your local copy of the repository, open `portal/js/config.js` and copy each of the six values into the matching line of `firebaseConfig`. Keep the quotes. Don't push yet.
5. **Check:** `projectId` in `config.js` matches the ID you wrote down, and `authDomain` starts with that same ID.
6. Click **Continue to console**.

These values aren't secrets: anyone can see them in the page source. The security rules (Step 5) decide what each person can see and change. You can find them again under **⚙ (gear) → Project settings → General → Your apps**.

### Step 3. Turn on Google sign-in

1. In the left menu, open **Authentication**. It may sit under **Build** or **Security**, or you can type "Authentication" in the console's search box. Click **Get started** if you see it.
2. Open the **Sign-in method** tab. Under **Add new provider**, choose **Google**.
3. Switch on **Enable**. Then fill in two fields:
   - **Public-facing name for project:** `CyberSugar Studios Team`
   - **Support email for project:** your email.
4. Click **Save**.
5. Open the **Settings** tab, then **Authorized domains**, and click **Add domain**. Enter `cybersugarstudios.com` and click **Add**. Leave the entries that are already there (`localhost` and two ending in `firebaseapp.com` and `web.app`).

This list belongs to the portal project only; APX's list doesn't change. When people sign in, Google's popup says "to continue to *your-portal-id*.firebaseapp.com". That's expected.

### Step 4. Create the database

1. In the left menu, open **Firestore Database** (under **Build** or **Databases & Storage**), and click **Create database**.
2. If it asks for an **edition**, choose **Standard**. Leave **Database ID** as `(default)`.
3. **Location:** choose **`nam5 (United States)`**. The email functions in Part 3 are set up for this location. It can't be changed later.
4. **Rules:** choose **Start in production mode**. This locks the database until the portal's rules go in.
5. Click **Create** and wait for the empty database screen.

### Step 5. Paste in the security rules

No terminal needed: this works like APX, in the Firebase console.

1. **Check the top left of the console says CyberSugar Team Portal.** Pasting these rules into the APX project would break APX.
2. Left menu: **Firestore Database**. Click the **Rules** tab.
3. Select everything in the editor and delete it.
4. Open `portal-backend/firestore.rules` from the repository, copy all of it, and paste it into the editor.
5. Click **Publish**.

### Step 6. Add an index

Still in **Firestore Database**, click the **Indexes** tab, then **Composite**, then **Create index** (or **Add index**). Make this one:

| Setting | Value |
|---|---|
| Collection ID | `tasks` |
| Field 1 | `projectId`, **Ascending** |
| Field 2 | `team`, **Ascending** |
| Query scope | **Collection** |

Click **Create**. It shows **Building** for a few minutes, then **Enabled**. If an index is ever missing, the portal shows a **Create the missing index** button that makes it in one click. (Earlier versions of this guide also had a `users` index on `status` and `teams`. The portal no longer uses it, so you can delete it or leave it.)

### Step 7. Go live

1. Commit and push `portal/js/config.js` (with the values from Step 2). GitHub Pages updates in a minute or two.
2. Open **cybersugarstudios.com/portal/** and click **Sign in with Google**.
3. You'll see **You're almost in**. That's expected: every new account waits for an admin, and there isn't one yet.

### Step 8. Make yourself the admin

1. In the Firebase console: **Firestore Database → Data** tab.
2. Click **users** in the first column, then your document in the second column. It's the only one, and its fields show your email.
3. Hover over the **`status`** field and click the pencil. Change `pending` to `active` (lowercase). Click **Update**.
4. Hover over the **`isAdmin`** field and click the pencil. Change `false` to `true`. Click **Update**.
5. Go back to the portal tab. Within a few seconds it switches to the dashboard on its own, with **Admin** in the top menu.
6. In the portal, click **Admin**. In the **People** list, tick your team on your own row (for example, **Business Administration**).

Part 1 is done.

---

## Part 2: Upload to Drive (optional)

This turns on the **Upload to Drive** button, which opens Google's file picker right in the task's team folder. It also lets the portal make and share each project's Drive folders for you. Firebase projects are also Google Cloud projects, so this part happens in the Google Cloud console.

### Step 9. Open the portal project in Google Cloud

1. Go to [console.cloud.google.com](https://console.cloud.google.com).
2. Click the project picker at the top of the page and choose **CyberSugar Team Portal**. Search by its ID if you need to.
3. **Check:** the address bar ends with `project=YOUR-PORTAL-ID`. Keep checking this at every step in Part 2.

### Step 10. Turn on the Picker and Drive APIs

1. Menu (☰) → **APIs & Services → Library**.
2. Search **Google Picker API**, open it, and click **Enable**.
3. Go back to the Library, search **Google Drive API**, and click **Enable**.

### Step 11. Check the sign-in consent screen

Firebase usually set this up when you turned on Google sign-in.

1. Menu → **Google Auth Platform** (in some views, **APIs & Services → OAuth consent screen**).
2. If it says it isn't configured yet, click **Get started** and fill in:
   - **App name:** `CyberSugar Studios Team`. **Support email:** your email.
   - **Audience:** **External**, unless you use Google Workspace and everyone on the team has an account on it (then choose **Internal**).
   - **Contact email:** your email. Agree to the policy and click **Create**.
3. Open **Audience**. If the publishing status is **Testing**, click **Publish app**. (Otherwise, only people listed under **Test users** can upload.) The portal only asks for the `drive.file` permission, which lets it see just the files people pick or upload with it. Google doesn't require a review for that.
4. Open **Data Access**, click **Add or remove scopes**, and search `drive.file`. Tick `…/auth/drive.file`, then click **Update** and **Save**.

### Step 12. Create the Picker key

1. Menu → **APIs & Services → Credentials**.
2. You'll see a key named **Browser key (auto created by Firebase)**. That's the `apiKey` already in `config.js`. Leave it alone.
3. Click **Create credentials → API key**. Then edit the new key's settings (**Edit API key**, or the key's name):
   - **Name:** `Portal Picker key`.
   - **Application restrictions:** **Websites**. Add `https://cybersugarstudios.com/*`.
   - **API restrictions:** **Restrict key**, then choose **Google Picker API**.
   - Click **Save**.
4. Copy the key (it starts with `AIza`).

### Step 13. Allow the website on the sign-in client

1. On the same **Credentials** page, under **OAuth 2.0 Client IDs**, open **Web client (auto created by Google Service)**.
2. Under **Authorized JavaScript origins**, click **Add URI** and enter `https://cybersugarstudios.com`, with no slash at the end.
3. Click **Save**, then copy the **Client ID** (it ends in `.apps.googleusercontent.com`).

### Step 14. Add the keys to the portal

1. In the Firebase console (portal project), open **⚙ → Project settings → General** and copy the **Project number**.
2. In `portal/js/config.js`, fill in `googleDrive`:

   ```js
   export const googleDrive = {
     apiKey: 'AIza…',                          // the Picker key from Step 12
     clientId: '…apps.googleusercontent.com',  // from Step 13
     appId: '1234567890',                      // the project number
   };
   ```

3. Commit and push.

### Step 15. Create a project to try it

There's nothing more to set up. The portal makes, links, and shares each project's folders:

1. In the portal, open **Projects → New project**. Leave **Create a Drive folder for this project** on, add the team members under **People and roles**, and click **Create project**.
2. The first time, Google asks you to let the portal "see, edit, create, and delete only the specific Google Drive files you use with this app". Click **Continue**.
3. In your Google Drive, open **CyberSugar Team Portal → (the project)**. It has a subfolder for each role, and a **Design Document** folder for the design document's images. Admins can edit the whole folder. Each member can edit the folders for their roles on that project and the Design Document folder, and the project page shows them just those.

**Test the upload:** open an Artist task in that project and click **Upload to Drive**. The picker opens on the Artist folder.

**How the folders keep up:**

- People who join a project later get edit access to their roles' folders. Changing someone's roles on a project moves their access to match. People who leave lose it, but the files they uploaded stay.
- Folders the portal shared before roles per project (the whole folder to every member) switch over by themselves: the next time you update Drive access, members move to their roles' folders.
- Google only lets the portal change a folder's sharing from the account that made it, so updates run in your browser. While you have the portal open and have used Drive in it, they happen on their own. Otherwise a pink bar at the top says who's waiting. Click **Update Drive access** and it's done.
- Renaming a project renames its folder. Deleting a project in the portal leaves its folder in your Drive.
- Already have folders for a project? Turn the switch off and paste their links instead. For an existing project, **Edit → Use pasted folder links instead** does the same.
- A project without folders (made with the switch off, or if Google wasn't reachable) has a **Create Drive folders** button on its page.
- Projects made before design documents had images get their **Design Document** folder the next time you update Drive access (the pink bar asks for it).

---

## Part 3: Email notifications (optional)

Each person can switch each of these emails off in the portal's Settings:
- right away, when someone assigns them a task or a checklist item
- Monday mornings at 8:00 Pacific, a list of their open assigned work
- Monday mornings, open tasks on their teams that nobody has taken

### Step 16. Move the portal project to the Blaze plan

Cloud Functions, which send the email, need the **Blaze (pay as you go)** plan. A team this size should stay inside the monthly free allowance.

1. In the Firebase console (portal project), click the plan name (**Spark**) at the bottom of the left menu, then **Upgrade**.
2. Choose **Blaze**, then choose a **Cloud Billing account**. You can use the same one APX uses: that only adds this project to the account. APX's plan doesn't change.
3. When it offers a **budget alert**, set a small one, such as $5. Alerts email you; they don't stop anything.

If APX shares the billing account and has a budget that covers all projects, the portal's costs will count toward that budget too.

### Step 17. Get a password for the sending mailbox

Email goes out through a Gmail or Google Workspace mailbox, such as info@cybersugarstudios.com if it's on Google:

1. Sign in to that mailbox's Google account and turn on **2-Step Verification**.
2. Go to [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) and create an app password named `Team portal`.
3. Copy the 16-character password. It's only shown once.

If that page says app passwords aren't available, a Workspace admin needs to allow them, or the account needs 2-Step Verification first.

### Step 18. Save the mailbox login as secrets

This is the only part that needs a terminal (Terminal on a Mac, PowerShell on Windows). Open it in your local copy of the repository and run these one at a time:

```bash
cd portal-backend
```

```bash
npm install
```

```bash
cd functions && npm install && cd ..
```

```bash
npx firebase login
```

A browser window opens. Sign in with the Google account that owns the portal project. If it says you're already logged in, that's fine: the next commands always pick the portal project, never APX.

```bash
npm run secret:set -- MAIL_USER
```

It shows the project it will use and asks for the ID:

```
  Command:  firebase functions:secrets:set MAIL_USER
  Project:  CyberSugar Team Portal  ·  ID cybersugar-team-portal  ·  number 1234567890
  This is the project in portal/js/config.js. Nothing else will be touched.

Type the project ID to continue:
```

```bash
npm run secret:set -- MAIL_USER
```

Check the name is the portal, not APX, and type the ID. If it asks to turn on the Secret Manager API, say yes. Then paste the full mailbox address.

```bash
npm run secret:set -- MAIL_PASS
```

After the project check, paste the app password, not the account's normal password.

Secrets are stored in the portal project's Secret Manager. They never go in a file.

### Step 19. Deploy the email functions

```bash
npm run deploy:functions
```

Type the ID when asked. The first deploy turns on several Google Cloud services in the portal project and takes a few minutes. Two things that may come up:

- **"How many days do you want to keep container images…":** accept the suggested number.
- **An error about Eventarc or permissions "propagating":** wait about five minutes, then run the same command again. This is normal on a project's first deploy.

**Test it:** in the portal, assign a task to someone else. They should get an email within a minute. You don't get one for assigning yourself. If nothing arrives, check **Functions → Logs** in the Firebase console.

The emails come from `CyberSugar Studios <info@cybersugarstudios.com>`. Gmail only sends as that address if it's the mailbox itself or one of its **Send mail as** aliases. To use a different From address, create `portal-backend/functions/.env` with a line like `MAIL_FROM=CyberSugar Studios <you@example.com>`, then deploy again. You can change `SMTP_HOST`, `SMTP_PORT`, and `PORTAL_URL` the same way.

---

## If something goes wrong

| What you see | What to do |
|---|---|
| "This domain isn't authorized" when signing in | Step 3, item 5: add `cybersugarstudios.com` to Authorized domains. |
| A loading error that mentions an index | The indexes are still building (Firestore → Indexes). Wait a few minutes. |
| "Missing or insufficient permissions" for everyone | The rules aren't installed in this project. Run Step 5 again. |
| Someone is stuck on "You're almost in" | An admin hasn't approved them yet (Admin → People), or for the first admin, `status` isn't exactly `active` (Step 8). |
| **Upload to Drive** is greyed out | The hint under it says why: either `googleDrive` in `config.js` is blank (or not pushed yet), or the project has no Drive folder yet (**Create Drive folders** on the project page). |
| "The Google Drive API isn't turned on" when creating a project | Step 10, item 3. Then click **Create Drive folders** on the project page. |
| "Your browser blocked Google's window" | Allow pop-ups for `cybersugarstudios.com`, then try again. |
| Someone sees "hasn't shared your role's folder with you yet" | The admin who made the folder clicks **Update Drive access** in the pink bar the next time they open the portal. |
| A member says "Missing or insufficient permissions" after an update | The rules changed. Paste the new `firestore.rules` again (Step 5). |
| Picker says the developer key is invalid | Step 12: the key must allow **Google Picker API** and `https://cybersugarstudios.com/*`. |
| Picker or sign-in mentions "origin" | Step 13: add `https://cybersugarstudios.com` to Authorized JavaScript origins. |
| Deploy says your login can't see the project | Typo in `projectId`, or `npx firebase login` with the right account. |

**Checking APX afterwards:** open the APX project in the Firebase console. Under **Firestore → Rules**, the published date hasn't changed; **Authentication → Users** and **Functions** look as before.

## Testing and local preview

These need no Firebase account. They use a local test project (`demo-cybersugar-portal`) that never touches your real projects.

```bash
cd portal-backend && npm test
```

That runs the security rules tests. It needs Java 21 for the local database.

```bash
cd portal-backend && npm run test:functions && npm run test:scripts
```

To preview the portal, run this from the repository root, then open `http://localhost:8765/portal/?demo`:

```bash
python3 -m http.server 8765
```

To try it against local emulators instead of demo data, run `npm run emulators` in `portal-backend` and open `http://localhost:8765/portal/?emulator`.

`portal/vendor/` holds the Firebase SDK and Preact bundles. To update them, change the versions in `portal-backend/package.json`, then run `npm install` and `npm run build:vendor`.

## Good to know

- **Who sees what:** members see tasks only for their roles, on projects they've joined. They see everyone whose access is on (name, photo, title, and roles), anyone on their projects, and every project in the Projects list (charter and budget included), so they can join one. Admins see everything and can "view as" any role from the header.
- **Titles:** admins give people titles, like "Character Artist" or "Foley Artist", under **Admin → People** (or when approving someone). Titles show next to names around the portal. People can't change their own.
- **Roles:** the teams an admin ticks under **Admin → People** are each person's usual roles. When people join a project, they pick which of their usual roles they'll work in there. To give someone other roles on one project, open the project, click **Edit**, and pick their roles under **People and roles**.
- **Project leads** can edit their project: its charter, dates, status, milestones, links, files, tags (from the studio's list), people's roles there, adding people, and handing the lead to another member. They can't take people off the project, delete it, or change its Drive folders. A lead who leaves the project gives up the lead spot.
- **Only admins** create, delete, and reorder projects (**Projects → Reorder**, the order everyone sees), take people off projects, set up Drive folders, make tags (**Admin → Project tags**), set titles, and decide which tasks and checklist items need a file.
- **Design documents:** each project has one, opened with **Design document** on the project page. Everyone on the project can read it and comment. The lead starts it from a template and chooses who edits it, either the whole document (**Settings** on the document) or one module at a time (**Settings** on a module). Admins can do everything a lead can. Every save keeps a version, and **History** shows what changed and can restore an older one.
- **The design document task:** when an admin has the portal open, it gives every live project's lead a **Write the design document** task, and moves the task to the new lead if the lead changes while it's still open. Until the document exists, leads see a reminder on their dashboard and on the project page.
- **Freezing:** the lead can freeze a module once it's settled. Its editors can't change it anymore. The lead still can, but has to give a reason, which is kept in its history.
- **Pitches** (**Projects → Pitches**) are design documents for game ideas. Anyone can write one. Whoever writes it runs it like a lead: they choose who edits it, and they can delete it. The whole studio can read and comment on pitches. An admin can click **Make it a project** to turn a pitch into a project, which keeps the document.
- **Images in design documents:** modules like Art Direction and the model sheets have image parts. **Add images from Drive** opens Google's picker on the project's Design Document folder, to upload new images there or pick ones already in it. **From this computer** works without Drive. Either way, the portal keeps a preview of each image (up to 1280 pixels across) with the document, so everyone on the project sees it right away, even without opening Drive. Click an image to see it larger, see it as a colorblind player would, and open the full-size file in Drive. Pitches work the same way, uploading to your own Drive.
- **Model sheets and the design bible:** the Design Bible module holds the rules every artist follows. Use **Add a model sheet** on it (or on Characters) for each character or creature: a turnaround (front, three-quarter, side, and back), expressions and poses, its colors, and its details.
- **Palettes:** add colors by hand, with the color picker, or with **Pick colors from an image**, which suggests an image's main colors and picks the exact color wherever you click. **See it as** shows the palette the way red-blind, green-blind, and blue-blind players see it, and the portal warns when two colors that look different to most people look alike to them.
- **Cover image:** the lead picks one under **Settings** on the document. It shows across the top of the document, on the cover of printouts and exports, and on a pitch's card.
- **Snapshots:** the lead can save a named copy of the whole document at a milestone, like "Pitch v1" or "Start of production" (**Snapshots** on the document). Anyone who reads the document can open one, read it as it was then, and see which modules have changed since. Deleting a snapshot doesn't change the document.
- **Exporting:** **Export** on the document (or on a snapshot) downloads the whole thing as one file. Pick a **Word document** (.docx, which stays editable and opens in Word, Google Docs, Pages, and LibreOffice), **PDF or paper** (opens the print window, with a cover, contents, and each section on its own page; choose **Save as PDF** as the printer), or a **Web page** (.html, one file with the images inside). Anyone who can read a document can export it, so people keep their pitches if they leave the studio.
- **Importing:** edit a **Web page** export (fix typos, rewrite a paragraph, change table cells, list items, loop steps, milestones, or the charter, add or remove rows and parts), then **Import** it on the same document. The portal lists every change, module by module, before anything is saved, and saves each module you leave ticked as a new version, so **History** can undo it. The lead can take a snapshot first (on by default). Modules saved in the portal after the file was exported are flagged and left unticked, so the file doesn't quietly undo someone's work. Frozen modules need a reason, and people who aren't the lead only bring back changes to the modules they edit. Images and palettes stay as they are in the portal, and modules are never added or deleted by an import. Files exported before December 6, 2026 work too: their modules and parts are matched by their titles and order instead of the ids newer exports carry.
- **When someone who wrote pitches leaves:** turning off their access or removing them (**Admin → People**) first lists their pitches with a **Download** button for each, so you can send them the Word documents. Their pitches stay in the portal either way, until someone deletes them.
- **Deleting a project** deletes its design document too, with its images and snapshots. Files in its Drive folders stay.
- **Profile pictures** come from Google and refresh at each sign-in. Anyone can upload their own instead under **Settings**, and switch back with **Use my Google photo**.
- **Removing someone:** turning off a person's access keeps their name on past work. Removing them deletes their portal account and takes them off every project. Either way, the portal also takes back their access to its project folders (the next time the folders' admin updates Drive access). Neither touches their Google account or files they own.
- **Drive storage:** project folders live in the Drive of the admin who created the project, but each uploaded file counts against the storage of whoever uploaded it.
- **Public files:** GitHub Pages publishes this whole repository, `portal-backend/` included. Nothing in it is secret. Passwords live in Secret Manager (Step 18), and the portal page asks search engines not to index it.
