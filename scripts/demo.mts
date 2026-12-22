// A populated Circles for design and performance work on this computer: about thirty fictional
// members with photos, connections, posts, replies, conversations, requests, gatherings and
// notifications. Local Supabase stack only: it refuses any other database, and nothing here is
// ever meant for production. Run after `supabase db reset` and `source tests/local-env.sh`:
//   node --import tsx scripts/demo.mts
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import postgres from "postgres";

const api = process.env.SUPABASE_URL ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? "";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(api) || process.env.DATA_ENV !== "development" || !secret) {
  console.error("Refusing: this only fills the local Supabase stack (source tests/local-env.sh first).");
  process.exit(1);
}
const sql = postgres("postgres://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
const password = process.env.TEST_PASSWORD!;

/** The same pseudo-random sequence on every run, so screenshots are comparable. */
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
const some = <T,>(list: T[], n: number) => [...list].sort(() => random() - 0.5).slice(0, n);
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

/** A soft two-colour photo stand-in, as a PNG. */
function photo(width: number, height: number, from: number[], to: number[]) {
  const row = width * 3 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    raw[y * row] = 0;
    for (let x = 0; x < width; x++) {
      const t = (x / width) * 0.55 + (y / height) * 0.45;
      const dx = x / width - 0.35, dy = y / height - 0.3;
      const glow = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 1.6) * 40;
      for (let c = 0; c < 3; c++)
        raw[y * row + 1 + x * 3 + c] = Math.min(255, Math.max(0, from[c] + (to[c] - from[c]) * t + glow + (random() - 0.5) * 6));
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4);
    data.copy(out, 8);
    let crc = ~0;
    for (const byte of out.subarray(4, 8 + data.length)) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    out.writeUInt32BE(~crc >>> 0, 8 + data.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const palettes = [
  [[38, 52, 88], [196, 140, 96]], [[24, 60, 54], [210, 200, 160]], [[70, 40, 60], [230, 170, 140]],
  [[30, 30, 34], [150, 160, 180]], [[90, 70, 50], [240, 220, 190]], [[20, 44, 80], [120, 190, 220]],
  [[60, 30, 30], [220, 130, 90]], [[44, 54, 40], [190, 200, 150]],
];
async function upload(bucket: string, path: string, body: Buffer) {
  const r = await fetch(`${api}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, apikey: secret, "Content-Type": "image/png", "x-upsert": "true" },
    body: new Uint8Array(body),
  });
  if (!r.ok) throw new Error(`upload ${bucket}: ${r.status} ${await r.text()}`);
}
async function account(email: string) {
  const r = await fetch(`${api}/auth/v1/admin/users`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, apikey: secret, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const body = await r.json();
  if (!r.ok) throw new Error(`account: ${r.status} ${JSON.stringify(body)}`);
  return body.id as string;
}

type Person = { first: string; last: string; headline: string; company: string; industry: string; city: string; country: string; code: string; communities: string[]; interests: string[]; bio: string; currently: string; looking: string; photo: boolean };
const cities: [string, string, string][] = [
  ["Amsterdam", "Netherlands", "NL"], ["Amsterdam", "Netherlands", "NL"], ["Amsterdam", "Netherlands", "NL"],
  ["Rotterdam", "Netherlands", "NL"], ["London", "United Kingdom", "GB"], ["Paris", "France", "FR"],
  ["Berlin", "Germany", "DE"], ["Lisbon", "Portugal", "PT"], ["New York", "United States", "US"],
  ["Copenhagen", "Denmark", "DK"], ["Milan", "Italy", "IT"], ["Antwerp", "Belgium", "BE"],
];
const roster: [string, string, string, string, string, string[]][] = [
  ["Sofia", "Lindqvist", "Founder", "Norrland Studio", "Design", ["founders", "designers"]],
  ["Daniel", "Okafor", "Partner", "Keel Ventures", "Finance and investment", ["investors", "finance"]],
  ["Mila", "de Vries", "Creative director", "Atelier Mila", "Fashion", ["creatives", "fashion"]],
  ["Kenji", "Takahashi", "Architect", "Takahashi & Roos", "Architecture", ["architects", "designers"]],
  ["Amara", "Nwosu", "Head of product", "Lumen Health", "Technology", ["product_builders", "technology"]],
  ["Lucas", "Bakker", "Chef and owner", "Restaurant Graan", "Hospitality", ["hospitality", "entrepreneurs"]],
  ["Zoë", "Østergaard", "Photographer", "Independent", "Art and culture", ["photographers", "artists"]],
  ["José María", "Fernández Ortega", "Managing director", "Casa Ortega Hotels", "Hospitality", ["executives", "hospitality"]],
  ["Anna-Sophie", "van der Berghe-Lindqvist", "Strategy consultant", "Berghe Advisory", "Entrepreneurship", ["consultants", "independents"]],
  ["Tom", "Hendriks", "CTO", "Fieldwork", "Technology", ["engineers", "developers"]],
  ["Leila", "Haddad", "Film producer", "North Sea Pictures", "Media", ["filmmakers", "creatives"]],
  ["Felix", "Wagner", "Composer", "Independent", "Music", ["musicians", "artists"]],
  ["Priya", "Raman", "Operating partner", "Brightline Capital", "Finance and investment", ["operators", "investors"]],
  ["Noah", "Visser", "Founder", "Tidal Coffee", "Entrepreneurship", ["founders", "hospitality"]],
  ["Camille", "Laurent", "Editor-in-chief", "Maison Review", "Media", ["writers", "creatives"]],
  ["Ruben", "Smit", "Product designer", "Studio Smit", "Design", ["designers", "product_builders"]],
  ["Hana", "Kobayashi", "Gallery director", "Galerie Kōbō", "Art and culture", ["artists", "creatives"]],
  ["Oliver", "Grant", "Investor", "Independent", "Finance and investment", ["investors", "founders"]],
  ["Elif", "Yılmaz", "Brand strategist", "Yılmaz & Co", "Design", ["consultants", "creatives"]],
  ["Matteo", "Ricci", "Founder", "Ricci Tailoring", "Fashion", ["fashion", "founders"]],
  ["Saskia", "Mulder", "Head of people", "Fieldwork", "Technology", ["executives", "operators"]],
  ["Ines", "Duarte", "Architect", "Duarte Arquitectos", "Architecture", ["architects", "independents"]],
  ["Benjamin", "Cohen", "Writer", "Independent", "Media", ["writers", "independents"]],
  ["Aisha", "Bello", "Software engineer", "Lumen Health", "Technology", ["engineers", "technology"]],
  ["Victor", "Lambert", "Sommelier", "Le Comptoir", "Hospitality", ["hospitality", "creatives"]],
  ["Femke", "Jansen", "Industrial designer", "Jansen Objects", "Design", ["designers", "founders"]],
  ["Ali", "Rahimi", "Venture builder", "Studio North", "Entrepreneurship", ["founders", "operators"]],
  ["Charlotte", "Dubois", "Lawyer", "Dubois Legal", "Other", ["independents", "consultants"]],
];
const interests = ["Entrepreneurship", "Arts & culture", "Travel", "Technology", "Design", "Architecture", "Hospitality", "Sport & wellness", "Food & wine", "Fashion", "Music", "Film", "Investing", "Books"];
const bios = [
  "Building calm, well-made things. Previously at two studios in Stockholm and London. Happiest with a sketchbook and a long lunch.",
  "I back founders early and stay for the long run. Mostly climate, health and tools for small teams.",
  "Fifteen years in hotels across three continents. Now trying to make hospitality feel personal again.",
  "Designing houses that age well. Interested in timber, light and how people actually live.",
  "Engineer turned product lead. I like hard problems that make someone's day a little easier.",
  "Photographing people and places that are disappearing. Exhibitions in Copenhagen, Paris and Tokyo.",
  "Advising family businesses on what comes next. Former strategy lead at a large retailer.",
];
const looking = ["Introductions to founders in health and climate.", "Collaborators for a small exhibition in spring.", "A good accountant who understands creative businesses.", "People who want to run together on Sunday mornings.", "Studio space in Amsterdam Oost.", ""];
const currentlyLines = ["Opening a second location in Rotterdam.", "Finishing a book about Dutch modernist houses.", "Hiring our first designer.", "Raising a seed round.", "Shooting a series in Lisbon.", ""];

const posts = [
  "We just opened the doors of our new studio on the Prinsengracht. If you're nearby on Friday, come by for coffee: we'd love to show you around.",
  "Looking for a structural engineer who enjoys working with reclaimed timber. Small residential project, start in March. Recommendations very welcome.",
  "Three things I learned from our first year of running a restaurant:\n\n1. Your regulars are your product team.\n2. Close one day a week, properly.\n3. The playlist matters more than you think.",
  "Anyone going to Design Week in Milan this April? Thinking of organising a small dinner for members on the Wednesday.",
  "Grateful to @joris for the introduction last week. Two coffees later we're working on something together.",
  "We're hiring a senior product designer in Amsterdam. Hybrid, four days a week, kind team. Message me if you know someone great.",
  "A short reflection after ten years of photographing the same street in Copenhagen: nothing changes, and then everything has. The new series opens at Galerie Kōbō in February.",
  "Does anyone have a good recommendation for a quiet place to work in Antwerp for a few days? Good coffee, decent Wi-Fi, no music.",
  "Reading list for the holidays: The Timeless Way of Building, The Creative Act, and a very old copy of Le Corbusier's Towards an Architecture that I found in a bookshop in Lisbon.",
  "Small win: our team finally shipped the accessibility work we've been talking about for a year. Screen reader users can now complete the whole sign-up flow.",
  "If you're thinking about raising a first round in 2027: start conversations three months before you need to, talk to people who said no to others, and keep a simple data room. Happy to share our template with anyone who asks.",
  "Running along the Amstel at 7 every Sunday. Slow pace, coffee afterwards. Join whenever you like.",
  "Our winter menu is out. Celeriac, smoked eel and a ridiculous amount of brown butter. Members get the first table on Thursdays.",
  "Question for the architects here: how do you handle clients who want everything to be white? Asking for a friend (the friend is me).",
  "We wrapped the shoot in Lisbon yesterday. Twelve days, four locations, one broken drone. Very proud of this team.",
  "Recommendation: the new exhibition at the Stedelijk is worth a slow afternoon. Go on a weekday morning if you can.",
  "Long one, sorry. I've been thinking about what makes a professional network actually useful, after leaving a large company where I had thousands of connections and nobody to call. It turned out the useful part was never the number. It was the handful of people who would pick up the phone, tell you honestly what they thought, and introduce you to someone without making it a transaction. Most platforms optimise for the opposite: reach, counts, visibility. What I hope we build here is quieter. Fewer people, more trust, more follow-through. If you have ideas for how we keep it that way as it grows, I'd love to hear them. Coffee is on me.",
  "Moving to Berlin in February for six months. Would love tips on neighbourhoods, and to meet members who are already there.",
];
const replies = ["Count me in.", "This is great, congratulations!", "I know exactly the right person, will send you a message.", "Agree with all three, especially the second.", "Would love to join if there's still room.", "Beautiful work.", "Saving this for later, thank you.", "Happy to help, let me know.", "Yes! Let's do it.", "We should talk, I'm working on something similar."];
const chat = [
  ["Hi! Lovely to meet you at the dinner last week.", "Likewise. Are you free for a coffee next Tuesday?", "Tuesday works. 10:00 at Tidal?", "Perfect, see you there."],
  ["Did you get a chance to look at the deck?", "Yes, this morning. A few thoughts on the pricing page. Call later?", "Sure, after 4 is good for me."],
  ["Thank you for the introduction to Daniel, really helpful conversation.", "So glad it worked out!"],
  ["Are you coming to the gathering on Thursday?", "Wouldn't miss it.", "Great, I'll save you a seat."],
  ["Quick question: who did your studio renovation?", "A small team from Haarlem, I'll send you their details.", "Thank you!"],
];

async function main() {
  const [{ count }] = await sql`select count(*)::int from public.members where designation = 'member'`;
  if (count > 0) throw new Error("This database already has members. Run supabase db reset first.");
  const [founder] = await sql`select id from public.members where designation = 'founder'`;
  if (!founder) throw new Error("No founder: source tests/local-env.sh after the reset.");
  const me: string = founder.id;
  await upload("avatars", `${me}/avatar-founder1.png`, photo(256, 256, [30, 40, 70], [200, 170, 140]));
  await sql`update public.profiles set avatar_path = ${me + "/avatar-founder1.png"}, headline = 'Founder', company = 'Circles',
    industry = 'Entrepreneurship', city = 'Amsterdam', country = 'Netherlands', country_code = 'NL',
    bio = 'Building Circles: a private network for people who make things happen.', communities = '{founders,entrepreneurs}',
    interests = '{Design,Travel,Food & wine}' where member_id = ${me}`;

  const ids: string[] = [];
  for (const [i, [first, last, headline, company, industry, communities]] of roster.entries()) {
    const id = await account(`demo${i + 1}@example.invalid`);
    ids.push(id);
    const [city, country, code] = pick(cities);
    const hasPhoto = i % 6 !== 5;
    const avatar = hasPhoto ? `${id}/avatar-${String(i).padStart(8, "0")}.png` : null;
    if (avatar) {
      const [a, b] = palettes[i % palettes.length];
      await upload("avatars", avatar, photo(256, 256, a, b));
    }
    const handle = (first + (i % 3 === 0 ? "." + last : last.slice(0, 1))).normalize("NFD").replace(/[^a-zA-Z.]/g, "").toLowerCase().slice(0, 30);
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into public.members (id, status, joined_at, is_test, notice_version, notice_at)
        values (${id}, 'active', ${minutesAgo(60 * 24 * (40 - i))}, true, '2026-12-21', now())`;
      await tx`insert into public.profiles (member_id, handle, first_name, last_name, headline, company, industry, city, country,
        country_code, bio, currently, looking_for, communities, interests, open_to, avatar_path, show_currently, show_links)
        values (${id}, ${handle}, ${first}, ${last}, ${headline}, ${company}, ${industry}, ${city}, ${country}, ${code},
        ${pick(bios)}, ${pick(currentlyLines)}, ${pick(looking)}, ${communities}, ${some(interests, 3 + (i % 3))},
        ${some(["coffee", "collaborators", "introductions", "advising", "mentoring", "hiring", "investing"], 2 + (i % 3))},
        ${avatar}, 'members', 'members')`;
      await tx`insert into public.member_settings (member_id, message_audience, welcomed_at) values (${id}, ${i % 2 ? "requests" : "connections"}, now())`;
    });
  }

  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const pair = (a: string, b: string, status: string, ago: number) =>
      tx`insert into public.connections (requester, addressee, status, created_at, responded_at)
        values (${a}, ${b}, ${status}, ${minutesAgo(ago)}, ${status === "pending" ? null : minutesAgo(ago - 30)})`;
    // The founder: fourteen connections, three waiting for an answer, two sent.
    for (const [i, id] of ids.slice(0, 14).entries()) await pair(i % 2 ? me : id, i % 2 ? id : me, "accepted", 60 * 24 * (20 - i));
    for (const [i, id] of ids.slice(14, 17).entries()) await pair(id, me, "pending", 60 * (5 + i * 7));
    for (const id of ids.slice(17, 19)) await pair(me, id, "pending", 60 * 30);
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++)
        if (random() < 0.22) await pair(ids[i], ids[j], "accepted", 60 * 24 * (10 + Math.floor(random() * 20)));

    // Posts over two weeks, with photos on some, replies and private reactions.
    const authors = [me, ...ids.slice(0, 16)];
    for (let n = 0; n < 46; n++) {
      const author = n === 0 ? me : pick(authors);
      const id = randomUUID();
      const media: string[] = [];
      if (n % 5 === 2) {
        for (let k = 0; k < 1 + (n % 3); k++) {
          const path = `${author}/photo-${id.slice(0, 8)}-${k}.png`;
          const [a, b] = pick(palettes);
          await upload("media", path, photo(900, 675, a, b));
          media.push(path);
        }
      }
      const created = minutesAgo(n * 330 + Math.floor(random() * 200) + 12);
      await tx`insert into public.posts (id, author, body, media, audience, created_at)
        values (${id}, ${author}, ${posts[n % posts.length]}, ${media}, ${n % 7 === 3 ? "connections" : "members"}, ${created})`;
      if (posts[n % posts.length].includes("@joris") && author !== me)
        await tx`insert into public.mentions (post_id, member_id, author, created_at) values (${id}, ${me}, ${author}, ${created})`;
      const commenters = some(authors.filter((a) => a !== author), Math.floor(random() * 5));
      let first: string | null = null;
      for (const [k, c] of commenters.entries()) {
        const cid = randomUUID();
        await tx`insert into public.comments (id, post_id, parent_id, author, body, created_at)
          values (${cid}, ${id}, ${k === 2 ? first : null}, ${c}, ${pick(replies)}, ${new Date(created.getTime() + (k + 1) * 9 * 60_000)})`;
        first ??= cid;
      }
      for (const r of some(authors.filter((a) => a !== author), Math.floor(random() * 7)))
        await tx`insert into public.post_reactions (post_id, member_id, emoji) values (${id}, ${r}, ${pick(["👍", "❤️", "👏", "🙏", "😂"])})`;
      if (n % 9 === 4) await tx`insert into public.saved_posts (member_id, post_id) values (${me}, ${id})`;
    }

    // Conversations: some unread, one long, and two requests waiting.
    const talk = async (other: string, lines: string[], unread: number, lastAgo: number, state: [string, string] = ["active", "active"]) => {
      const [low, high] = me < other ? [me, other] : [other, me];
      const [c] = await tx`insert into public.conversations (member_low, member_high, created_at, last_message_at)
        values (${low}, ${high}, ${minutesAgo(lastAgo + lines.length * 7)}, ${minutesAgo(lastAgo)}) returning id`;
      await tx`insert into public.conversation_members (conversation_id, member_id, state, last_read_at) values
        (${c.id}, ${me}, ${state[0]}, ${minutesAgo(lastAgo + unread * 7 + 1)}), (${c.id}, ${other}, ${state[1]}, ${minutesAgo(lastAgo)})`;
      for (const [k, body] of lines.entries()) {
        const fromMe = (lines.length - k) > unread && k % 2 === 1;
        await tx`insert into public.messages (conversation_id, sender, body, client_id, created_at)
          values (${c.id}, ${fromMe ? me : other}, ${body}, ${randomUUID()}, ${minutesAgo(lastAgo + (lines.length - 1 - k) * 7)})`;
      }
    };
    await talk(ids[0], chat[0], 1, 14);
    await talk(ids[1], chat[1], 0, 95);
    await talk(ids[2], chat[2], 0, 60 * 26);
    await talk(ids[4], chat[3], 2, 40);
    await talk(ids[3], chat[4], 0, 60 * 24 * 4);
    const long = Array.from({ length: 64 }, (_, k) => [
      "Morning! Did you see the plans for the new building?", "Yes, I think the facade works really well.", "The courtyard is the best part.",
      "Agreed. Shall we walk past it on Friday?", "Sounds good.", "I'll bring the drawings.", "Perfect.", "See you then.",
    ][k % 8] + (k % 8 === 7 ? "" : ""));
    await talk(ids[5], long, 3, 60 * 3);
    await talk(ids[14], ["Hello Joris, I'm working on a hotel project in Porto and would love your advice on community programmes."], 1, 60 * 2, ["request_in", "request_out"]);
    await talk(ids[15], ["Hi! We met briefly in Milan. Could I ask you a question about memberships?"], 1, 60 * 9, ["request_in", "request_out"]);

    // Gatherings ahead, one of them the founder's.
    const gathering = async (host: string, title: string, days: number, category: string, guests: string[], capacity = 8) => {
      const starts = new Date(Date.now() + days * 86_400_000);
      starts.setUTCHours(18, 30, 0, 0);
      const [g] = await tx`insert into public.gatherings (host, title, summary, category, visibility, starts_at, ends_at, capacity, area)
        values (${host}, ${title}, ${"A small, relaxed evening. Bring someone interesting."}, ${category}, 'members', ${starts},
        ${new Date(starts.getTime() + 3 * 3_600_000)}, ${capacity}, ${"Amsterdam Centrum"}) returning id`;
      await tx`insert into public.gathering_details (gathering_id, place, arrangements) values (${g.id}, 'Restaurant Graan, Keizersgracht', 'We share the bill.')`;
      for (const m of guests) await tx`insert into public.gathering_guests (gathering_id, member_id, state) values (${g.id}, ${m}, 'attending')`;
    };
    await gathering(ids[5], "Winter supper at Graan", 2, "private_dinner", [me, ids[0], ids[3]]);
    await gathering(ids[0], "Studio visit and coffee", 5, "creative", [ids[6], ids[9]]);
    await gathering(me, "First members' drinks", 9, "social", [ids[1], ids[2], ids[4], ids[7]], 20);
    await gathering(ids[12], "Founders' breakfast", 13, "founders", [ids[13]]);

    // The founder's notifications: some new, most seen.
    const note = async (category: string, kind: string, actor: string, link: string, ago: number, read: boolean) =>
      tx`insert into public.notifications (recipient, category, kind, actor, link, created_at, read_at)
        values (${me}, ${category}, ${kind}, ${actor}, ${link}, ${minutesAgo(ago)}, ${read ? minutesAgo(ago - 5) : null})`;
    for (const [i, id] of ids.slice(14, 17).entries()) await note("connections", "connection.request", id, "/app/network/requests", 60 * (5 + i * 7), i > 0);
    await note("messages", "message.request", ids[14], "/app/messages", 120, false);
    await note("replies", "post.comment", ids[2], "/app/network", 300, false);
    await note("mentions", "post.mention", ids[3], "/app/network", 60 * 20, true);
    await note("gatherings", "gathering.joined", ids[1], "/app/gatherings", 60 * 30, true);
    for (let k = 0; k < 10; k++) await note("connections", "connection.accepted", ids[k], "/app/network", 60 * 24 * (3 + k), true);
  });
  // As in production, the founder is verified. Two fictional members show the other combinations:
  // a verified Affiliate with their section filled in, and a verified Member.
  await sql`insert into admin.verifications (member_id, verified_by, note) values (${me}, ${me}, 'Demo') on conflict do nothing`;
  const named = async (first: string, last: string) =>
    (await sql`select member_id from public.profiles where first_name = ${first} and last_name = ${last}`)[0]?.member_id as string | undefined;
  const partner = await named("Sofia", "Lindqvist");
  const known = await named("Oliver", "Grant");
  if (partner) {
    await sql`update public.members set designation = 'affiliate' where id = ${partner}`;
    await sql`insert into admin.designations (member_id, designation, set_by, note) values (${partner}, 'affiliate', ${me}, 'Demo')`;
    await sql`insert into admin.verifications (member_id, verified_by, note) values (${partner}, ${me}, 'Demo')`;
    await sql`insert into public.affiliate_profiles (member_id, organisation, services, expertise, places, website, offer)
      values (${partner}, 'Norrland Studio', 'Interior and furniture design for homes, studios and small hotels.',
        ${["Interiors", "Furniture", "Hospitality design"]}, 'Amsterdam, Stockholm', 'https://example.com',
        'A first walk-through of your space without charge, and members-only studio evenings.')`;
  }
  if (known) await sql`insert into admin.verifications (member_id, verified_by, note) values (${known}, ${me}, 'Demo')`;
  await sql.end();
  console.log(`Filled: ${ids.length} members, posts, conversations, gatherings and notifications. Sign in as reviewer@example.invalid.`);
}
await main();
