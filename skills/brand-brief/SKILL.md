---
name: brand-brief
description: Build or update brand-brief.md, the short file that tells the other skills what the user sells, who buys it and how they sound. Use when the user asks for a brand brief or wants to set up their voice, when another skill needs a brief and none exists, or when the user states a lasting preference ("never use emojis", "always sign off with my name"). Not for writing posts; that is post-writer.
---

# Brand brief

Interview the user briefly and save the answers to `brand-brief.md`. The other skills read it to match the user's voice and pick the call to action. It needs no UniLink account.

Answer in the user's language. The field names in the file stay in English so the other skills can find them; the values are in the user's words and language.

## The file

`brand-brief.md` in the current working folder:

```markdown
# Brand brief

Updated: YYYY-MM-DD

## Offer
What the user sells or does.

## Customer
One real customer: who they are and why they came.

## Main action
The one thing a reader should do after a post.

## Stance
A view the user holds that peers in their field would argue with.

## Story
One recent story from the user's work.

## Voice
Two or three words.

## Preferences
- Lasting preferences, one per line, in the user's words.
```

Every field holds the user's answer or `TBD`. Write what the user said, tidied for grammar only. Never fill a field with a guess, an example or a likely answer: an empty answer, a skip or "I don't know" is `TBD`.

## Steps

### 1. Look for an existing brief

Read `brand-brief.md` if it exists.

- **It exists and the user stated a lasting preference:** go to step 4.
- **It exists and the user wants to change it:** show the current fields and ask which to change. Ask only the questions for those fields in step 2.
- **It exists and another skill sent you here:** it already has what that skill needs. Go back to that skill.
- **It does not exist:** go to step 2 with all six questions.

### 2. Interview

Ask one question at a time and wait for the answer. Ask at most six:

1. **Offer:** "What do you sell or offer, in one or two sentences?"
2. **Customer:** "Think of one real customer. Who are they, and why did they come to you?" A first name or a role is enough.
3. **Main action:** "After reading a post, what's the one thing you want people to do?"
4. **Stance:** "What do you believe about your field that others in it would argue with?"
5. **Story:** "Tell me one thing that happened in your work recently: a client, a mistake, a result."
6. **Voice:** "Describe how you want to sound in two or three words."

Skip a question when the user already answered it earlier in this conversation; use their words from there.

When the customer answer is "everyone" or a broad group ("small businesses", "women 25-45"), push back once: "Posts work better for one person. Who is one customer you actually had?" This follow-up is not one of the six. If the second answer is still broad, write `TBD` and the broad answer in brackets after it.

The user can say "skip" or "enough" at any point. The rest of the fields become `TBD`.

Done when each of the six fields has an answer, a skip, or `TBD`.

### 3. Save

- **With file access:** write `brand-brief.md` in the working folder. When the file already exists, change only the fields the user answered, keep the rest, and update the date.
- **Without file access** (claude.ai, ChatGPT): print the whole file in one Markdown code block and tell the user to save it to their Project, or keep it and paste it at the start of the next chat.

Show the user the finished brief, with the `TBD` fields listed, so they can fill them later.

If another skill sent you here, go back to it now.

Done when the brief is saved or printed and shown.

### 4. Record a lasting preference

A lasting preference is a rule the user wants kept in every post ("never use emojis", "no hashtags on LinkedIn", "always end with a question"). A one-off request for the current post is not one.

1. Add it as one line under `## Preferences`, in the user's words. If it contradicts a line already there, replace that line.
2. Update the date and save as in step 3.
3. Confirm in one line: "Saved to your brand brief: …"

When no brief exists yet, create the file with every other field as `TBD` and this one preference, then offer the interview.

## UniLink tools used

None.
