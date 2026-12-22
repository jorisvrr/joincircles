// Look at every email without sending it, or send all of them to one address of your own.
//   npm run email preview [folder]   writes each email as an HTML page
//   npm run email test               asks for a Resend key and an address, and sends only there
import { mkdirSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { samples } from "../lib/emails/samples";

const ask = (question: string, hidden = false) =>
  new Promise<string>((done) => {
    const line = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    line.question(question, (answer) => (line.close(), console.log(), done(answer.trim())));
    if (hidden) (line as unknown as { _writeToOutput: () => void })._writeToOutput = () => {};
  });
async function test() {
  /* The new images aren't on the website before approval, so test emails load them from this commit on GitHub. */
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const images = `https://raw.githubusercontent.com/jorisvrr/joincircles/${commit}/public/email`;
  if (!(await fetch(images + "/circles-letter-1.gif", { method: "HEAD" })).ok) throw new Error("Push this commit first: the images aren't on GitHub yet.");
  const key = process.env.RESEND_API_KEY ?? (await ask("Paste a Resend API key (it stays hidden), then press Enter: ", true));
  const to = await ask("Your own test address: ");
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) throw new Error("One address, please.");
  const all = Object.entries(samples(images));
  if ((await ask(`Send ${all.length} test emails to ${to} and nobody else? Type yes: `)) !== "yes") return console.log("Nothing sent.");
  for (const [name, email] of all) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Circles <hello@joincircles.vip>", to: [to], subject: email.subject, html: email.html, text: email.text }),
    });
    console.log(response.ok ? "Sent    " : "Refused " + response.status, name);
    await new Promise((done) => setTimeout(done, 700));
  }
}

const [command, folder = "email-previews"] = process.argv.slice(2);
if (command === "preview") {
  mkdirSync(folder, { recursive: true });
  for (const [name, email] of Object.entries(samples(pathToFileURL(resolve("public/email")).href))) {
    writeFileSync(`${folder}/${name}.html`, email.html);
    writeFileSync(`${folder}/${name}.txt`, `Subject: ${email.subject}\n\n${email.text}\n`);
  }
  console.log("Written to " + resolve(folder));
} else if (command === "test") await test().catch((e) => (console.error(e.message), process.exit(1)));
else console.log("Use: npm run email preview [folder] | npm run email test");
