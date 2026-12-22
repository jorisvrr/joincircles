# Emails

Every email is one letter: a black plate with the turning Orbit, then text set like correspondence on off-white. The parts are in [lib/emails/design.ts](../lib/emails/design.ts), the words in [lib/emails/letters.ts](../lib/emails/letters.ts), and sending, retries and duplicate prevention in [lib/server/mail.ts](../lib/server/mail.ts). Emails to members go through [lib/server/member-mail.ts](../lib/server/member-mail.ts), which keeps a record of each without its text. Nothing in `lib/emails` sends anything. Member emails go out only while the [platform](PLATFORM.md) is open.

| Email | Goes to | Sent |
| --- | --- | --- |
| Confirmation, “Thank you, …” | Applicant | After an application is stored |
| Acceptance, “You’re in.” | Applicant | After an approval is saved |
| New application, alert, weekly summary | Founder | By the website |
| Invitation, “You’re invited.” | Someone invited | When you make an invitation link with **Email the invitation** ticked, or press **Email again**. Holds their personal link and when it ends. During the beta it says they are among the first |
| Code, “123456 is your Circles code” | Whoever accepts a link | When they confirm their email address. Works for 15 minutes |
| Access, “Come in.” | Someone invited before links existed | With a code from the review room, for accounts made that way |
| Welcome | Member | Once, when their profile is finished |
| New password, password changed | Member | When they ask for it, and after it changed |
| Announcement | Members who want them | When you tick **Also by email** |
| Updates | Members who turned it on | At most one a day, only a number and a link |

## Design

- **One picture, never words in it.** The plate is an image, so no mail app can recolour it. It is at most 600 px wide, linked to the website, described as “Circles”, and its first frame is the finished logo for apps that don’t play GIFs. Where reduced motion is supported and preferred, a still image replaces it.
- **Light by default.** The Gmail app on iPhone flips the colours of dark emails but not their images. That turned the earlier black design white. A light letter flips into a dark one and the plate stays black. Apple Mail gets its own dark colours.
- **Parts:** `heading`, `paragraph`, `statement` (one fact that matters), `facts` (a short list), `action` and `signature`. Each writes its HTML and plain text together. The tall plate (`occasion`) is only for becoming a member.
- **One action at most,** and none before there is something to open. The acceptance has no button for that reason.
- **Applicants’ addresses aren’t verified.** Nothing they typed goes into their emails except a first name made only of letters.
- Layout is tables and inline styles. The style block only refines, so the letter also reads well where it is removed.

`npm test` checks these rules for every email, along with contrast, size and that the picture and its links exist. Add a new email to [lib/emails/samples.ts](../lib/emails/samples.ts) and it is checked too.

## Look before you send

```sh
npm run email preview   # writes every email to email-previews/ as pages, with fictional details
npm run email test      # sends every email to one address that you type, and nowhere else
```

The test asks for a Resend key. Make a temporary one with **Sending access**, and delete it afterwards. The images come from the pushed commit, so push first. Look at the result in Gmail on a computer, Gmail and Mail on an iPhone, each in light and dark. Outlook on Windows may show only the first frame of the logo.

## The turning logo

[design/email/logo.py](../design/email/logo.py) models the ring and the blue point and renders the frames in Blender; [design/email/plates.py](../design/email/plates.py) sets them on the plate and writes the GIFs with ffmpeg.

```sh
blender -b -P design/email/logo.py -- axis frames 110 512
python3 design/email/plates.py frames public/email
```

`axis` turns the ring around the line through its blue point, so the point stays still and the logo is never mirrored. The founder chose it in December 2026; the other two, `turn` and `tumble`, are kept for comparison. Emails that were already sent keep loading the old files: never change or remove a file in `public/email` or `public/email-orbit.png`. Give a new version a new number.

## The picture next to the sender

Nothing in an email’s code sets this. Each mail service decides, from its own source. As checked in December 2026:

| Where | What it takes | Now |
| --- | --- | --- |
| Gmail | A Google account for `hello@joincircles.vip` with the logo as its picture. [Resend describes this](https://www.resend.com/docs/knowledge-base/how-do-i-send-with-an-avatar.md); Google doesn’t guarantee it for mail sent through another service | Free, may work |
| iPhone Mail | [Branded Mail in Apple Business](https://support.apple.com/guide/business/abcb761b19d2/web). Apple verifies the organisation and reviews the logo | Needs a registered organisation |
| Gmail, certain | [BIMI](https://knowledge.workspace.google.com/admin/security/set-up-bimi) with a certificate: a CMC needs 12 months of public logo use, a VMC a registered trademark (and is the only one Apple accepts) | Not yet possible, and roughly $1,400–1,750 a year |
| Outlook | Its own Microsoft profiles; it doesn’t support BIMI | Not dependable |

DNS on that date: SPF and DKIM are in place for Resend; DMARC is `p=none`, which only watches. BIMI needs `p=quarantine` or `reject`. Tighten it only after DMARC reports show that all genuine mail passes, forwarding included. Incoming mail for the domain goes through Namecheap’s forwarding (the MX records). `hello@joincircles.vip`, the address in every footer, is a forwarder there (Domain List, Manage, Redirect Email), not a mailbox: it receives, and answers go out from the inbox it forwards to. Leave those and the SPF record at the root as they are, or that mail stops.
