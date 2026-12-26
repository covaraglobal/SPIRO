# SPIRO
Sports talent analytics: 100+ sports with a dashboard each. For cricket: match data, trained ML model, AI analysis, development plan and a source-cited chatbot.

## Run it
    python -m venv .venv
    source .venv/bin/activate        # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    cp .env.example .env             # Windows: copy .env.example .env
    python backend/train.py
    uvicorn app.main:app --app-dir backend --reload
Open http://localhost:8000

For a quick demo without Firebase, set `DEV_AUTH=1` and `ADMIN_EMAILS=admin@example.com` in `.env`.
Never enable DEV_AUTH on a deployed server.

## Google sign-in (Firebase)
1. console.firebase.google.com > create a project.
2. Authentication > Sign-in method > enable Google.
3. Authentication > Settings > Authorized domains > make sure `localhost` is listed.
4. Project settings > Your apps > add a Web app. Copy apiKey, authDomain, projectId, appId into `.env`.
5. Put your own Google email in `ADMIN_EMAILS`, and set `DEV_AUTH=0`.

## AI key (one is enough)
- Gemini: https://aistudio.google.com/apikey -> `GEMINI_API_KEY`
- Groq: https://console.groq.com/keys -> `GROQ_API_KEY`

Without a key, analysis uses built-in rules and the chatbot shows the matching notes.
Never commit `.env`.

## Database
SQLite (`data/spiro.db`) by default. For Supabase set `DATABASE_URL` to the connection string.

## About the model
Scikit-learn logistic regression / random forest, chosen by cross-validation. It is trained on
**simulated** players, so its accuracy says nothing about real cricketers. To use real data:
`python backend/train.py players.csv` (columns listed in `backend/train.py`).
Age, height and weight are not model inputs.

## Chatbot (RAG)
Sources are the files in `knowledge/`. They are short starter notes, not official coaching material:
replace them with sources you trust and check the rules against the current MCC Laws.
Format: `# Title`, then `## Section` blocks. Retrieval uses Gemini embeddings when a key is set,
otherwise TF-IDF. The corpus is small, so no FAISS or Chroma is needed yet.

## Privacy
Players see only their own data; admins see everyone. Name and email are not sent to the AI provider.
If players are under 18, get a parent's or guardian's consent.

## Tests
    pip install pytest
    pytest tests

## Sports
Cricket has the ML tier. Every other sport has session tracking, charts, goals and AI notes.
The chatbot's starter notes are mostly about cricket; add documents for other sports to `knowledge/`.

## Admin
Admins (from `ADMIN_EMAILS`) can view and edit every dashboard and goal, see sign-in records,
block users and delete their SPIRO data. Passwords are held by Google, not by SPIRO.
Deleting a user does not delete their Google/Firebase account. Tell players that admins can see their data.

## Deploy on Vercel
1. Import the repo and set **Root Directory** to `SPIRO`.
2. Add environment variables: `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`,
   `FIREBASE_APP_ID`, `ADMIN_EMAILS`, `DATABASE_URL` (Supabase pooler string) and a Gemini or Groq key.
3. Add your `.vercel.app` domain to Firebase > Authentication > Authorized domains.

The model is trained during the build. Demo sign-in does not work on Vercel.
