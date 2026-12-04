# Team portal setup

The portal lives at **cybersugarstudios.com/portal/**. Nothing on the main site links to it.

- `portal/` is the app. It's plain HTML, CSS, and JavaScript served by GitHub Pages, with no build step.
- `portal-backend/` holds the Firestore security rules, the email notification functions, and the tests. You deploy these from your computer with the Firebase CLI.

Until Firebase is set up, `/portal/` opens in **demo mode**: sample people and projects, saved only in your browser. You can open the demo any time with `/portal/?demo`.

Plan on about 30 minutes for steps 1 to 6. Steps 7 and 8 are optional and can wait.

## 1. Create the Firebase project

1. Go to [console.firebase.google.com](https://console.firebase.google.com) and choose **Create a project**. Name it something like `cybersugar-portal`. Google Analytics isn't needed.
2. Open **Project settings → General → Your apps**, choose the web icon (`</>`), and register an app named "Team portal". Hosting isn't needed: GitHub Pages serves the site.
3. Copy the `firebaseConfig` values it shows into `portal/js/config.js`. These values are public identifiers, not secrets. The security rules decide what each person can see and change.

## 2. Turn on Google sign-in

1. **Build → Authentication → Get started → Sign-in method → Google → Enable.** Pick a support email and save.
2. **Authentication → Settings → Authorized domains → Add domain:** `cybersugarstudios.com`. (`localhost` is already there for local testing.)

Anyone with a Google account can sign in, but new accounts wait on a "You're almost in" screen until an admin approves them and picks their team. Pending accounts can't read anything.

## 3. Create the database

1. **Build → Firestore Database → Create database.**
2. Choose **Start in production mode**, then a location. `nam5 (United States)` is a good default. You can't change the location later.

## 4. Deploy the security rules

You need [Node.js 22](https://nodejs.org) on your computer.

```bash
cd portal-backend
```

```bash
npm install
```

```bash
npx firebase login
```

```bash
npx firebase use --add
```

Pick the project you just made and give it the alias `default`. This writes `.firebaserc`; commit it so the next person can skip this step.

```bash
npm run deploy:rules
```

This deploys the rules and the two database indexes the portal's queries need. Indexes take a few minutes to build. Until they finish, non-admins may see a loading error.

## 5. Publish and sign in

Commit and push `portal/js/config.js`, wait for GitHub Pages to update, then open **cybersugarstudios.com/portal/** and sign in with Google. You'll land on "You're almost in".

## 6. Make yourself the first admin

In the Firebase console, open **Firestore Database → users** and click your document (it has your email). Edit three fields:

| Field | Type | Value |
|---|---|---|
| `status` | string | `active` |
| `isAdmin` | boolean | `true` |
| `teams` | array | add a string: `Business Administration` (or your team) |

The portal updates on its own. From then on, approve everyone else from **Admin → People**, and create projects from **Projects → New project**.

Team names must match exactly: Artist, Voice Actor, Musician, Audio, Writer, Programmer, or Business Administration.

## 7. Google Drive uploads (optional)

Without this, people can still attach Drive links by hand. With it, "Upload to Drive" opens Google's file picker inside the right team folder.

1. Open [console.cloud.google.com](https://console.cloud.google.com) and select the same project (Firebase projects are Google Cloud projects).
2. **APIs & Services → Library:** enable the **Google Picker API** and the **Google Drive API**.
3. **Google Auth Platform → Branding:** set the app name ("CyberSugar Studios Team") and a support email. Under **Audience**, choose **Internal** if everyone uses your Google Workspace. Otherwise choose **External**, then either publish the app or add each teammate as a test user. The portal asks only for the `drive.file` scope, which lets it see just the files people pick or upload with it.
4. **APIs & Services → Credentials → Create credentials → API key.** Restrict it:
   - Application restrictions: **Websites**, add `https://cybersugarstudios.com/*`.
   - API restrictions: **Google Picker API**.
5. On the same page, open the OAuth client named **Web client (auto created by Google Service)** and add `https://cybersugarstudios.com` under **Authorized JavaScript origins**.
6. Fill in `googleDrive` in `portal/js/config.js`:
   - `apiKey`: the key from step 4.
   - `clientId`: the client ID from step 5.
   - `appId`: the **project number** from Firebase **Project settings → General**.

For each project, make one Drive folder with a subfolder per team, share it with the team (Editor access), and paste the links into the project's settings in the portal. Uploads go to the task's team subfolder, or to the project folder if that team has none.

## 8. Email notifications (optional)

The functions send three kinds of email, and each person can turn each one off in Settings:

- right away, when someone is assigned a task or a checklist item
- Monday mornings at 8:00 Pacific, a list of their open assigned work
- Monday mornings, open tasks on their teams that nobody has taken

Cloud Functions need the **Blaze (pay as you go)** plan. A studio this size should stay inside the free monthly allowance, but set a budget alert anyway: **Usage and billing → Details & settings → Create budget**.

The email goes out through a Gmail (or Google Workspace) account over SMTP:

1. On the sending account, turn on 2-Step Verification, then create an **App password** at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords).
2. Install the function dependencies and save the account's credentials as secrets. Each `secrets:set` command prompts for its value.

```bash
cd portal-backend/functions && npm install && cd ..
```

```bash
npx firebase functions:secrets:set MAIL_USER
```

```bash
npx firebase functions:secrets:set MAIL_PASS
```

`MAIL_USER` is the full email address. `MAIL_PASS` is the app password, not the account password.

3. Deploy:

```bash
npm run deploy:functions
```

The "From" address defaults to `CyberSugar Studios <info@cybersugarstudios.com>`. Gmail only sends as that address if it's the sending account or one of its **Send mail as** aliases. To use a different address, create `portal-backend/functions/.env` with a line such as `MAIL_FROM=CyberSugar Studios <you@example.com>`, then deploy again. Other settings you can change the same way: `SMTP_HOST`, `SMTP_PORT`, and `PORTAL_URL`.

Never put passwords or keys in files in this repository. Use `functions:secrets:set`.

## Testing and local preview

The security rules tests need Java 21 for the Firestore emulator:

```bash
cd portal-backend && npm test
```

```bash
cd portal-backend && npm run test:functions
```

To preview the portal, serve the repository root with any static server and open `/portal/?demo`:

```bash
python3 -m http.server 8765
```

To try it against local Firebase emulators instead of the demo data, run `npm run emulators` in `portal-backend` and open `http://localhost:8765/portal/?emulator`.

`portal/vendor/` holds the Firebase SDK and Preact bundles. To update them, change the versions in `portal-backend/package.json`, then run `npm install` and `npm run build:vendor`.

## Good to know

- **Who sees what:** members see tasks only for their own teams, and only on projects they've joined. They see teammates on their teams, and every project in the Projects list, so they can join one. Admins see everything and can "view as" any role from the header.
- **Removing someone:** turning off a person's access keeps their name on past work. Removing them deletes their portal account. Neither deletes their Google account or Drive files.
- **Public files:** GitHub Pages publishes this whole repository, `portal-backend/` included. Nothing in it is secret, and the portal page asks search engines not to index it.
