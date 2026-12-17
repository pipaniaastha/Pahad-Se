# Mountain Watch

PahadSe checks the official district websites for new notices and shows how each one affects a saved trip.

**Status: planned, not built.** Start it only after the site is live and Bedrock works.

## What changes from plan v3

| Plan v3 | Now |
|---|---|
| A person finds and adds every order | The app finds new notices. A person still approves the rule. |
| Automatic feeds are left out | Two official websites are in. News stays manual. |
| An order counts only after approval | An unread notice about this road shows at once as "Call the police first" |

## Sources

| Source | Found on 17 Dec 2026 | Decision |
|---|---|---|
| Kullu district, `hpkullu.nic.in` | Notices with a title, start date, end date and PDF. The home page lists the snow and black ice order for the Rohtang road (No. 5116-27/MA). | Build first |
| Lahaul-Spiti district, `hplahaulspiti.nic.in` | Daily road status reports, weather notices and advisories | Build second |
| Lahaul-Spiti `/road-status/` page | A simple open/closed table. Another website says it can be out of date. | Do not use for decisions |
| IMD API | Has district and highway warnings, but IMD asks you to register a public IP address | Skip. Lambda has no fixed IP by default. |
| News | Useful for jams | Add by hand. Automatic only if everything else is finished. |

**Not proven yet:** the order seen on the Kullu site is for Rohtang, not the tunnel. Tunnel rules may appear only in the news or on police pages. If so, say it.

## How it works

1. **Watch:** EventBridge starts a Lambda every 30 minutes.
2. **Detect:** compare notice links and file hashes with DynamoDB. Skip anything already seen.
3. **Keep:** save the original file in S3.
4. **Read:** Bedrock returns facts, each with the exact words that prove it.
5. **Check:** code confirms those words are in the text, then sorts the notice by road.
6. **Approve:** a person confirms the rule on the admin page.
7. **Re-check:** run `rules.ts` again for each saved trip. Email if the answer gets worse.

## What each source can do

| Source | Strongest effect |
|---|---|
| Official order, approved | Don't go |
| Order reported by news, approved. The page says "reported by". | Don't go |
| Official notice about this road, not yet approved | Call the police first |
| Snow forecast | Don't go, marked "our snow warning" |
| News of a jam | Call the police first |
| Social posts and unknown sites | Nothing. Show only to the admin. |

Nothing found automatically can ever make an answer softer. Only an approved change can.

## What every update must show

- Source name and link, and whether it is official or a news report
- Published time and event time, kept separate
- Valid from and until, or "not stated"
- When PahadSe last checked
- The exact words behind each fact
- "Read by AI, not yet checked" or "Checked by a person"

## Extra tests

1. The same notice is found twice: one record, one email.
2. A Rohtang notice arrives: the tunnel answer does not change.
3. An unapproved tunnel notice arrives: the answer becomes at least "Call the police first".
4. The website is down or its layout changes: "We could not check", never "no new notices".
5. Bedrock returns words that are not in the notice: that fact stays blank.
6. A notice has passed its end date: no effect.
7. A news story is approved as a jam: it never shows as an official closure.

## Limits to say openly

- It checks every 30 minutes. It is not live.
- It covers two district websites and one road.
- An order shared only on WhatsApp or social media will be missed.

## Cut line

If no real notice has been found automatically by **Saturday noon**, upload notices by hand and keep the rest.
