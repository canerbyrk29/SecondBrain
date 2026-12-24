# Second Brain

**Your personal memory assistant that saves your notes and web links, connects related ideas automatically, and answers your questions using only what you saved.**

![Second Brain Workspace](docs/screenshot.png)

---

## What Is Second Brain?

Every day we read useful articles, jot down quick ideas, and bookmark links we promise to revisit—and then forget where we put them.

**Second Brain** solves that in one calm, single-screen workspace:

- **Drop anything into one box.** Write a quick thought or paste a web link. Second Brain automatically tells the difference.
- **No manual organizing.** Every note and web page automatically gets up to 3 clean topic labels, and web links are automatically read and summarized for you.
- **Ideas connect themselves.** Whenever you save something new, Second Brain looks through your older notes and connects related thoughts together—showing *why* they are connected and letting you jump straight between them in one click.
- **Ask questions and trust the answers.** Chat with your saved notes on the right side of the screen. Every answer is built strictly from your own notes and comes with clickable source cards so you can verify every claim or open the original article. If nothing in your notes answers the question, it simply tells you so instead of making things up.

---

## How Everything Works (A to Z)

### 1. One Smart Capture Box
At the top-left of the screen, there is a single text box:
- **If you write text:** It saves right away as a personal note, picks up to 3 clean topic tags automatically, and links it to related older notes.
- **If you paste a single web link:** It recognizes the link, reads the page for you, writes a short summary, adds up to 3 topic tags, and connects it to older notes on similar topics.
- **No duplicate links:** If you paste a web link you already saved earlier, Second Brain won't clutter your feed with a copy—it gently tells you it's already saved and jumps straight to the existing card.

### 2. Instant Search & Easy Filtering
Right below the capture box, you can narrow down your feed anytime:
- **Live search:** Type any word to search across note titles, summaries, and full text immediately.
- **Type filter:** Switch between **All**, **Notes** (your own writing), and **Links** (saved web pages).
- **Topic filters:** Click any topic tag (each tag shows how many notes use it) to focus on one subject at a time, or click a tag directly on any note card.

### 3. Automatic Related Notes ("İlişkili Notlar")
At the bottom of every note card, you'll see a **Related Notes** list:
- Connections work in **both directions**—if a new note relates to an older one, both cards show the link to each other.
- Each connection explains **how** it was matched (by meaning, by shared topics, or manually) along with a simple relevance score.
- A note will **never link to itself** because new notes are matched against your older notes before being stored.
- Clicking any related note smoothly scrolls straight to that note and briefly highlights it so you never lose your place.

### 4. Ask Your Notes (With Proof)
On the right side of the workspace is your personal Q&A chat:
- Ask any question about what you have saved, or click one of the starter questions to try it right away.
- Every reply shows whether it was written as a fresh summary or pulled directly from matching passages, along with how the notes were found.
- Below each reply, clickable **Source Cards** show the exact notes used. Click **Jump to note** to highlight that card in your feed, or **Open URL** to visit the original website in a new tab.
- If none of your notes cover the topic you asked about, Second Brain plainly says no matching notes were found.

### 5. Clean Bilingual Experience (English & Turkish)
Switch between **EN** and **TR** in the top-right corner at any time. Topic tags always stay clean and consistent across both languages—uppercase letters like `AI` and `API` stay properly formatted without breaking into odd characters.

### 6. Works Out of the Box—and Scales Up Smoothly
- **Ready immediately:** Even without connecting any external accounts, Second Brain opens in **Demo Mode** with realistic sample notes so you can try capturing, linking, searching, deleting, and chatting right away.
- **Live mode:** When you add your personal account keys for live web page reading, long-term memory, database syncing, and smart answer writing, the top bar switches to **Live** and runs the full live experience automatically. If any single service is unavailable, the rest of the app keeps working smoothly without crashing.

---

## Services Used

Second Brain brings together four tools behind the scenes:
- **Convex** — Keeps notes, tags, connections, and chat history stored and searchable.
- **Firecrawl** — Reads pasted web links and turns them into clean summaries and tags.
- **Supermemory** — Finds meaningful connections across older notes and helps retrieve the right memories when you ask a question.
- **Gemini** — Turns retrieved notes into short, clear answers with numbered citations.

---

## Running Second Brain on Your Own Computer

1. **Download the project and install packages:**
   ```bash
   npm install
   ```
2. **Copy the example settings file (optional, for Live mode):**
   ```bash
   cp .env.example .env
   ```
   Fill in any keys you want to use in `.env` (leave them blank if you just want to try Demo Mode).
3. **Start the app:**
   ```bash
   npm run dev
   ```
4. **Open your browser** and go to `http://localhost:3000`.

---

## Built for Build Break

This project was created for [Build Break](https://buildbreak.sh). You can read the evidence-based build history in [`hackathon.md`](./hackathon.md).
