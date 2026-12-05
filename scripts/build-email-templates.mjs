// Builds the Supabase Auth email templates for Linkto and Linkto Pages.
//
//   node scripts/build-email-templates.mjs
//
// Writes supabase/email-templates/<app>/NN-name.html and the README table.
// Edit the copy or the layout here, run it, and paste the changed files into
// Supabase (Authentication → Emails → Templates) in the matching project.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "supabase", "email-templates");

const APPS = {
  linkto: {
    name: "Linkto",
    project: "zgwngociohvmiirroocg",
    site: "https://www.linkto.in",
    siteLabel: "linkto.in",
    tagline: "Creator links tracked from click to purchase",
    secureUrl: "https://www.linkto.in/forgot-password",
    // public/brand/linkto-app-icon.png: the Linkto app icon (512px, its corners rounded in the
    // image, like the Pages one, so clients that ignore border-radius still show a tile).
    logo: "https://www.linkto.in/brand/linkto-app-icon.png",
  },
  pages: {
    name: "Linkto Pages",
    project: "fchuewnsahhzcdculalw",
    site: "https://pages.linkto.in",
    siteLabel: "pages.linkto.in",
    tagline: "Part of Linkto",
    secureUrl: "https://pages.linkto.in",
    // Linkto Pages uses the Linkto app icon (the k), the same as Linkto's emails.
    logo: "https://www.linkto.in/brand/linkto-app-icon.png",
  },
};

// Light, quiet and on one left edge: the app icon and name, a heading, one line of
// copy, one ink button, a hairline, the small print. Cyan appears only in the logo
// and the links. Apple Mail, iOS Mail and Outlook follow the reader's dark mode
// through the classes below; Gmail's apps invert the light colours on their own.
const C = {
  page: "#f4f5f7",
  card: "#ffffff",
  border: "#e6e8ec",
  ink: "#0b1220",
  body: "#475467",
  muted: "#6b7280",
  faint: "#8a93a3",
  well: "#f7f8fa",
  rule: "#eceef2",
  link: "#0e7490",
  pagesGrey: "#5b6472",
};
const DARK = {
  page: "#0b0e13",
  card: "#12161d",
  border: "#232a35",
  ink: "#f3f5f8",
  body: "#b3bcc9",
  muted: "#8d97a6",
  well: "#171c24",
  rule: "#232a35",
  link: "#3fd0e8",
  pagesGrey: "#9aa3b2",
};
const FONT = "Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'Geist Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0">
<tr><td class="btn" align="center" bgcolor="${C.ink}" style="background-color:${C.ink};border-radius:10px;">
  <a class="btn-a" href="${href}" style="display:inline-block;padding:13px 24px;font-family:${FONT};font-size:15px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">${label}</a>
</td></tr></table>`;
}

function codeBox(token) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="well" bgcolor="${C.well}" style="background-color:${C.well};border:1px solid ${C.border};border-radius:12px;padding:22px 24px;">
  <div class="t-muted" style="font-family:${FONT};font-size:12px;line-height:16px;font-weight:500;color:${C.muted};">Your code</div>
  <div class="t-ink code" style="margin-top:8px;font-family:${MONO};font-size:34px;line-height:42px;font-weight:600;letter-spacing:10px;color:${C.ink};">${token}</div>
</td></tr></table>`;
}

function infoBox(rows) {
  const cells = rows
    .map(
      ([label, value], i) => `<tr><td class="${i ? "rule-top" : ""}" style="padding:${i ? "14px" : "0"} 0 ${i === rows.length - 1 ? "0" : "14px"} 0;${i ? `border-top:1px solid ${C.rule};` : ""}">
  <div class="t-muted" style="font-family:${FONT};font-size:12px;line-height:18px;font-weight:500;color:${C.muted};">${label}</div>
  <div class="t-ink" style="margin-top:2px;font-family:${FONT};font-size:15px;line-height:22px;font-weight:500;color:${C.ink};word-break:break-all;">${value}</div></td></tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="well" bgcolor="${C.well}" style="background-color:${C.well};border:1px solid ${C.border};border-radius:12px;padding:18px 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${cells}</table>
</td></tr></table>`;
}

function name(app) {
  // "Linkto Pages" sets "Pages" in grey, as the logo lockup does.
  const [first, ...rest] = app.name.split(" ");
  return rest.length
    ? `${first} <span class="t-pages" style="color:${C.pagesGrey};font-weight:500;">${rest.join(" ")}</span>`
    : first;
}

function page(app, t) {
  const preheaderPad = "&#847;&zwnj;&nbsp;".repeat(6);
  const dark = `
    body,.bg-page{background-color:${DARK.page} !important;}
    .bg-card{background-color:${DARK.card} !important;border-color:${DARK.border} !important;}
    .well{background-color:${DARK.well} !important;border-color:${DARK.border} !important;}
    .rule,.rule-top{border-color:${DARK.rule} !important;}
    .t-ink{color:${DARK.ink} !important;}
    .t-body{color:${DARK.body} !important;}
    .t-muted{color:${DARK.muted} !important;}
    .t-pages{color:${DARK.pagesGrey} !important;}
    .t-link{color:${DARK.link} !important;}
    .btn{background-color:#ffffff !important;}
    .btn-a{color:${C.ink} !important;}`;
  // Outlook.com marks its dark mode with data-ogsc (text) and data-ogsb (backgrounds).
  const outlookDark = dark.replace(/\n    \./g, "\n    [data-ogsc] .").replace(/,\./g, ",[data-ogsc] .").replace("body,", "");
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(t.subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@600&display=swap" rel="stylesheet">
<style>
  :root{color-scheme:light dark;supported-color-schemes:light dark;}
  body{margin:0;padding:0;-webkit-text-size-adjust:100%;}
  a{text-decoration:none;}
  @media only screen and (max-width:520px){
    .wrap{padding:16px 12px 32px 12px !important;}
    .px{padding-left:25px !important;padding-right:25px !important;}
    .card-pad{padding:32px 24px 28px 24px !important;}
    .h1{font-size:22px !important;line-height:30px !important;}
    .code{font-size:28px !important;letter-spacing:7px !important;}
  }
  @media (prefers-color-scheme:dark){${dark}
  }${outlookDark}
</style>
</head>
<body class="bg-page" style="margin:0;padding:0;background-color:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page};">${t.preheader}${preheaderPad}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg-page" bgcolor="${C.page}" style="background-color:${C.page};">
<tr><td align="center" class="wrap" style="padding:40px 16px 48px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td class="bg-card card-pad" bgcolor="${C.card}" style="background-color:${C.card};border:1px solid ${C.border};border-radius:16px;padding:40px 44px 36px 44px;font-family:${FONT};">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="padding:0 10px 0 0;line-height:0;font-size:0;"><img src="${app.logo}" width="28" height="28" alt="" style="display:block;width:28px;height:28px;border:0;outline:none;text-decoration:none;border-radius:7px;"></td>
    <td class="t-ink" style="font-family:${FONT};font-size:17px;line-height:22px;font-weight:600;letter-spacing:-0.2px;color:${C.ink};">${name(app)}</td>
  </tr></table>
  <h1 class="t-ink h1" style="margin:36px 0 0 0;font-family:${FONT};font-size:26px;line-height:34px;font-weight:600;letter-spacing:-0.5px;color:${C.ink};">${t.heading}</h1>
  <p class="t-body" style="margin:12px 0 28px 0;font-family:${FONT};font-size:15px;line-height:24px;color:${C.body};">${t.body}</p>
${t.action}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="rule" style="padding:32px 0 0 0;border-bottom:1px solid ${C.rule};font-size:0;line-height:0;">&nbsp;</td></tr></table>
  <p class="t-muted" style="margin:20px 0 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${C.muted};">${t.note}</p>
</td></tr>
<tr><td class="px" style="padding:24px 45px 0 45px;font-family:${FONT};">
  <p class="t-muted" style="margin:0;font-size:12px;line-height:19px;color:${C.faint};">${app.name} &middot; ${app.tagline} &middot; <a class="t-link" href="${app.site}" style="color:${C.link};text-decoration:none;">${app.siteLabel}</a></p>
  <p class="t-muted" style="margin:6px 0 0 0;font-size:12px;line-height:19px;color:${C.faint};">${t.reason}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}

function templates(app) {
  const n = app.name;
  const accountReason = `You're getting this because of a change on your ${n} account.`;
  const securityReason = `You're getting this because of a security change on your ${n} account.`;
  const secureNote = `If this was you, there's nothing to do. If it wasn't, <a class="t-link" href="${app.secureUrl}" style="color:${C.link};text-decoration:none;font-weight:500;">reset your password</a> right away.`;
  return [
    {
      file: "01-confirm-signup.html",
      template: "Confirm sign up",
      subject: `Confirm your email for ${n}`,
      preheader: `Confirm your email to finish creating your ${n} account.`,
      heading: "Confirm your email",
      body: `Thanks for signing up. Confirm this is your email address to finish creating your ${n} account.`,
      action: button("{{ .ConfirmationURL }}", "Confirm email"),
      note: "This link works once. Didn't sign up? Ignore this email and no account will be created.",
      reason: `You're getting this because this email was used to sign up for ${n}.`,
    },
    {
      file: "02-invite-user.html",
      template: "Invite user",
      subject: `You're invited to ${n}`,
      preheader: `Accept your invite and set up your ${n} account.`,
      heading: `You're invited to ${n}`,
      body: `You've been invited to join ${n}. Accept the invite to set up your account.`,
      action: button("{{ .ConfirmationURL }}", "Accept invite"),
      note: "This link works once. Weren't expecting this? You can ignore this email.",
      reason: `You're getting this because someone invited this email to ${n}.`,
    },
    {
      file: "03-magic-link.html",
      template: "Magic link",
      subject: `Your ${n} sign-in link`,
      preheader: `Your link to sign in to ${n}. No password needed.`,
      heading: `Sign in to ${n}`,
      body: `Use this link to sign in to your ${n} account. No password needed.`,
      action: button("{{ .ConfirmationURL }}", "Sign in"),
      note: "This link works once. Didn't ask for it? Ignore this email. Nobody can sign in without it.",
      reason: `You're getting this because someone asked to sign in to ${n} with this email.`,
    },
    {
      file: "04-change-email-address.html",
      template: "Change email address",
      subject: `Confirm your new email for ${n}`,
      preheader: `Confirm the new email address on your ${n} account.`,
      heading: "Confirm your new email",
      body: `Confirm the new email address for your ${n} account.`,
      action: infoBox([
        ["Current email", "{{ .Email }}"],
        ["New email", "{{ .NewEmail }}"],
      ]) + `<div style="height:24px;line-height:24px;font-size:0;">&nbsp;</div>` + button("{{ .ConfirmationURL }}", "Confirm change"),
      note: "This link works once. Didn't ask for this? Ignore this email and your email stays the same.",
      reason: accountReason,
    },
    {
      file: "05-reset-password.html",
      template: "Reset password",
      subject: `Reset your ${n} password`,
      preheader: `Choose a new password for your ${n} account.`,
      heading: "Reset your password",
      body: `We got a request to reset the password for your ${n} account. Choose a new one below.`,
      action: button("{{ .ConfirmationURL }}", "Reset password"),
      note: "This link works once. Didn't ask for this? Ignore this email and your password stays the same.",
      reason: `You're getting this because someone asked to reset the password for this email on ${n}.`,
    },
    {
      file: "06-reauthentication.html",
      template: "Reauthentication",
      subject: `Your ${n} confirmation code`,
      preheader: `Enter this code in ${n} to confirm the change on your account.`,
      heading: "Confirm it's you",
      body: `Enter this code in ${n} to confirm this change on your account.`,
      action: codeBox("{{ .Token }}"),
      note: "Didn't ask for this? Ignore this email. Never share this code with anyone.",
      reason: accountReason,
    },
    {
      file: "07-password-changed.html",
      template: "Security: Password changed",
      subject: `Your ${n} password was changed`,
      preheader: `The password on your ${n} account was just changed.`,
      heading: "Your password was changed",
      body: `The password on your ${n} account was just changed.`,
      action: infoBox([["Account", "{{ .Email }}"]]),
      note: secureNote,
      reason: securityReason,
    },
    {
      file: "08-email-changed.html",
      template: "Security: Email address changed",
      subject: `Your ${n} email was changed`,
      preheader: `The email address on your ${n} account was just changed.`,
      heading: "Your email address was changed",
      body: `The email address on your ${n} account was just changed.`,
      action: infoBox([
        ["Old email", "{{ .OldEmail }}"],
        ["New email", "{{ .Email }}"],
      ]),
      note: secureNote,
      reason: securityReason,
    },
    {
      file: "09-phone-changed.html",
      template: "Security: Phone number changed",
      subject: `Your ${n} phone number was changed`,
      preheader: `The phone number on your ${n} account was just changed.`,
      heading: "Your phone number was changed",
      body: `The phone number on your ${n} account was just changed.`,
      action: infoBox([
        ["Old number", "{{ .OldPhone }}"],
        ["New number", "{{ .Phone }}"],
      ]),
      note: secureNote,
      reason: securityReason,
    },
    {
      file: "10-identity-linked.html",
      template: "Security: Identity linked",
      subject: `A new sign-in method was added to ${n}`,
      preheader: `A new way to sign in was linked to your ${n} account.`,
      heading: "A sign-in method was added",
      body: `A new way to sign in was linked to your ${n} account.`,
      action: infoBox([
        ["Account", "{{ .Email }}"],
        ["Method", "{{ .Provider }}"],
      ]),
      note: secureNote,
      reason: securityReason,
    },
    {
      file: "11-identity-unlinked.html",
      template: "Security: Identity unlinked",
      subject: `A sign-in method was removed from ${n}`,
      preheader: `A sign-in method was removed from your ${n} account.`,
      heading: "A sign-in method was removed",
      body: `A sign-in method was removed from your ${n} account.`,
      action: infoBox([
        ["Account", "{{ .Email }}"],
        ["Method", "{{ .Provider }}"],
      ]),
      note: secureNote,
      reason: securityReason,
    },
    {
      file: "12-mfa-factor-enrolled.html",
      template: "Security: MFA method added",
      subject: `Two-step verification added to ${n}`,
      preheader: `A two-step verification method was added to your ${n} account.`,
      heading: "Two-step verification added",
      body: `A new two-step verification method was added to your ${n} account.`,
      action: infoBox([
        ["Account", "{{ .Email }}"],
        ["Method", "{{ .FactorType }}"],
      ]),
      note: secureNote,
      reason: securityReason,
    },
    {
      file: "13-mfa-factor-unenrolled.html",
      template: "Security: MFA method removed",
      subject: `Two-step verification removed from ${n}`,
      preheader: `A two-step verification method was removed from your ${n} account.`,
      heading: "Two-step verification removed",
      body: `A two-step verification method was removed from your ${n} account.`,
      action: infoBox([
        ["Account", "{{ .Email }}"],
        ["Method", "{{ .FactorType }}"],
      ]),
      note: secureNote,
      reason: securityReason,
    },
  ];
}

export function buildAll() {
  const out = {};
  for (const [key, app] of Object.entries(APPS)) {
    out[key] = {
      ...app,
      templates: templates(app).map((t) => ({
        file: t.file,
        template: t.template,
        subject: t.subject,
        html: page(app, t),
      })),
    };
  }
  return out;
}

function readme(all) {
  const rows = all.linkto.templates
    .map((t, i) => `| ${t.file} | ${t.template} | ${t.subject} | ${all.pages.templates[i].subject} |`)
    .join("\n");
  return `# Supabase auth email templates

Branded templates for Supabase Auth (Authentication → Emails → Templates): a
white card on a light grey page with the Linkto app icon, one ink button and
small print under a hairline. They follow the reader's dark mode in Apple Mail,
iOS Mail and Outlook; Gmail's apps darken them on their own.

- \`linkto/\` goes into the Linkto project (\`${APPS.linkto.project}\`).
- \`pages/\` goes into the Linkto Pages project (\`${APPS.pages.project}\`).

Generated by \`node scripts/build-email-templates.mjs\`. Edit the copy there,
run it, and paste the changed files into Supabase. Don't edit the HTML by hand.

| File | Supabase template | Subject (Linkto) | Subject (Pages) |
|---|---|---|---|
${rows}

Notes
- Every link template uses \`{{ .ConfirmationURL }}\`, so it works with both the
  PKCE flow and the implicit flow. Reauthentication shows a code (\`{{ .Token }}\`).
- The logo loads from the Linkto site, so it needs the site to be live; if it
  doesn't load, the emails still read fine. Linkto: \`${APPS.linkto.logo}\`;
  Pages: \`${APPS.pages.logo}\` (from public/brand, with the logo's 14/64
  corners drawn in, so they match in clients that ignore border-radius).
- Paste both sets again after this design ships: **the Pages templates into
  the Pages project** and the Linkto templates into the Linkto project. Both
  show the Linkto app icon (the k), which is already live on linkto.in.
- The 7 "Security" templates are notifications. Each has its own on/off switch
  in Supabase. Turn on "Password changed" and "Email address changed"; turn on
  the others only if the app uses phone numbers, linked sign-in methods or
  two-step verification.
- The security notes link to ${APPS.linkto.secureUrl} (Linkto) and
  ${APPS.pages.secureUrl} (Pages).
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const all = buildAll();
  for (const [key, app] of Object.entries(all)) {
    for (const t of app.templates) {
      const path = join(outDir, key, t.file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, t.html);
    }
  }
  writeFileSync(join(outDir, "README.md"), readme(all));
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(all));
  console.log(`Wrote ${Object.values(all).reduce((n, a) => n + a.templates.length, 0)} templates to ${outDir}`);
}
