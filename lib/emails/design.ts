import { site } from "../site";

/**
 * The email design system: one letter, built from a few parts. A black plate with the turning Orbit,
 * then text set like correspondence on off-white. See docs/EMAILS.md for why it is made this way.
 *
 * Every part writes its HTML and its plain text together, so the two never say different things.
 * Layout is tables and inline styles, because Outlook and the Gmail app ignore most else. The style
 * block in the head only refines: phones, Apple Mail's dark mode and reduced motion.
 */
export type Email = { subject: string; html: string; text: string };
export type Part = { html: string; text: string };

/* Light is the default everywhere. Gmail and Outlook derive their own dark version from it; Apple Mail
   uses `dark`. The plate is an image, so no client can turn it white. */
const light = { paper: "#f6f5f3", ink: "#121214", soft: "#5a5a61", line: "#d9d7d2", blue: "#2b5cd1" };
const dark = { paper: "#161618", ink: "#f4f3f1", soft: "#a9a9b0", line: "#37373b", blue: "#7aa2ff" };
const plate = "#09090b";
const serif = "ui-serif,'New York','Iowan Old Style',Charter,Georgia,'Times New Roman',serif";
const sans = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
const body = `font-family:${serif};font-size:18px;line-height:29px;color:${light.ink}`;
const small = `font-family:${sans};font-size:14px;line-height:21px;color:${light.soft}`;

export const escape = (value: string) => value.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const row = (style: string, inner: string, name = "") =>
  `<tr><td${name && ` class="${name}"`} style="${style}">${inner}</td></tr>`;
const link = (href: string, label: string, style = `color:${light.blue};text-decoration:none`) =>
  `<a href="${escape(href)}" class="blue" style="${style}">${escape(label)}</a>`;

/** The line the letter opens with. */
export const heading = (text: string): Part => ({
  html: row(
    `font-family:${serif};font-size:44px;line-height:48px;letter-spacing:-0.9px;color:${light.ink};padding-bottom:28px`,
    `<h1 class="ink display" style="margin:0;font:inherit;font-weight:400;letter-spacing:inherit;color:${light.ink}">${escape(text)}</h1>`,
  ),
  text: text + "\n",
});
export const paragraph = (text: string): Part => ({
  html: row(body + ";padding-bottom:18px", escape(text), "ink"),
  text,
});
/** One fact that deserves its own place on the page, such as when access opens. */
export const statement = (label: string, value: string): Part => ({
  html: row(
    "padding:14px 0 32px",
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="line soft" style="border-top:1px solid ${light.line};padding-top:20px;${small}"><span class="blue" style="color:${light.blue};font-size:11px">&#9679;</span>&nbsp; ${escape(label)}</td></tr>
<tr><td class="line ink" style="border-bottom:1px solid ${light.line};padding:4px 0 22px;font-family:${serif};font-size:32px;line-height:40px;letter-spacing:-0.4px;color:${light.ink}">${escape(value)}</td></tr>
</table>`,
  ),
  text: `${label}: ${value}`,
});
/** Several short facts, one per line. */
export const facts = (list: [string, string][]): Part => ({
  html: row(
    "padding:6px 0 26px",
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="line" style="border-bottom:1px solid ${light.line}">
${list.map(([label, value]) => `<tr><td class="line soft" width="38%" valign="top" style="border-top:1px solid ${light.line};padding:12px 16px 12px 0;${small}">${escape(label)}</td><td class="line ink" valign="top" style="border-top:1px solid ${light.line};padding:12px 0;font-family:${sans};font-size:15px;line-height:21px;color:${light.ink}">${escape(value)}</td></tr>`).join("\n")}
</table>`,
  ),
  text: list.map(([label, value]) => `${label}: ${value}`).join("\n"),
});
/** For the rare email that asks for one action. Never two in a letter. */
export const action = (label: string, href: string): Part => ({
  html: row(
    "padding:10px 0 32px",
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="act" bgcolor="${light.ink}" style="background:${light.ink};padding:15px 28px"><a href="${escape(href)}" class="act" style="font-family:${sans};font-size:16px;line-height:20px;font-weight:500;color:${light.paper};text-decoration:none">${escape(label)}</a></td></tr></table>`,
  ),
  text: `${label}: ${href}`,
});
export const signature: Part = {
  html: row(body + ";padding-top:10px", "Circles", "ink"),
  text: "Circles",
};

export type Letter = {
  subject: string;
  /** What the inbox shows after the subject. */
  preview: string;
  parts: Part[];
  /** Why this email came, or how to undo it. Small, last. */
  note?: { text: string; link?: { label: string; href: string } };
  /** The tall plate is only for the moment someone becomes a member. */
  occasion?: boolean;
  /** Where replies and questions go. Left out of the founder's own emails. */
  contact?: string;
  /** Where the images are served. Only test emails use another place than the website. */
  images?: string;
};

export function letter({ subject, preview, parts, note, occasion, contact, images = site.url + "/email" }: Letter): Email {
  const [name, height] = occasion ? ["circles-invitation-1", 340] : ["circles-letter-1", 200];
  const places: [string, string][] = [
    [site.domain, site.url],
    ["@" + site.instagram.handle, site.instagram.url],
    ...(contact ? ([[contact, "mailto:" + contact]] as [string, string][]) : []),
  ];
  const html = `<!doctype html>
<html lang="en" dir="ltr" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${escape(subject)}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><style>td,a,span,h1{font-family:Georgia,serif !important}</style><![endif]-->
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
a{text-decoration:none}
@media (max-width:480px){.gap{padding-left:26px !important;padding-right:26px !important}.top{padding-top:40px !important}.display{font-size:38px !important;line-height:42px !important}.place{display:block !important;width:auto !important;text-align:left !important;padding:0 0 12px !important}}
@media (prefers-color-scheme:dark){.paper{background:${dark.paper} !important}.ink{color:${dark.ink} !important}.soft{color:${dark.soft} !important}.line{border-color:${dark.line} !important}.blue{color:${dark.blue} !important}.act{background:${dark.ink} !important;color:${dark.paper} !important}}
</style></head>
<body class="paper" style="margin:0;padding:0;background:${light.paper};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escape(preview)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" class="paper" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${light.paper}" style="background:${light.paper}"><tr><td align="center">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;text-align:left">
<tr><td style="font-size:0;line-height:0"><a href="${site.url}"><picture><source media="(prefers-reduced-motion:reduce)" srcset="${images}/${name}.png"><img src="${images}/${name}.gif" width="600" height="${height}" alt="Circles" style="display:block;width:100%;max-width:600px;height:auto;border:0;background:${plate};color:#ffffff;font-family:${serif};font-size:20px;text-align:center"></picture></a></td></tr>
<tr><td class="gap top" style="padding:56px 56px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${[...parts, signature].map((part) => part.html).join("\n")}
</table></td></tr>
<tr><td class="gap" style="padding:52px 56px 56px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="line" style="border-top:1px solid ${light.line};padding-top:22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
${places.map(([label, href], i) => `<td class="place" align="${i === 0 ? "left" : i === places.length - 1 ? "right" : "center"}" style="${small}">${link(href, label, `color:${light.ink};text-decoration:none`).replace('class="blue"', 'class="ink"')}</td>`).join("\n")}
</tr></table></td></tr>
${note ? row(`padding-top:22px;${small};font-size:13px;line-height:20px`, escape(note.text) + (note.link ? " " + link(note.link.href, note.link.label) : ""), "soft") : ""}
</table></td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  const text = [
    ...[...parts, signature].map((part) => part.text),
    ["--", ...places.map(([label, href]) => (href.startsWith("https://www.instagram") ? label + " " + href : label))].join("\n"),
    ...(note ? [note.text + (note.link ? `\n${note.link.label}: ${note.link.href}` : "")] : []),
  ].join("\n\n").replace(/\n{3,}/g, "\n\n");
  return { subject, html, text };
}
