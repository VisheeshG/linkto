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
    tagline: "Creator links tracked from click to purchase.",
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
    tagline: "Part of Linkto.",
    secureUrl: "https://pages.linkto.in",
    // public/brand/pages-app-icon.png: the Linkto Pages app icon (512px), served by the Linkto site.
    logo: "https://www.linkto.in/brand/pages-app-icon.png",
  },
};

const C = {
  page: "#020617",
  ink: "#020617",
  sub: "#06343d",
  body: "#334155",
  muted: "#64748b",
  card: "#ffffff",
  well: "#f1f5f9",
  codeBg: "#0f172a",
  code: "#22d3ee",
  link: "#0b6677",
  footer: "#94a3b8",
  footerDim: "#64748b",
  // The logo's cyan (brand-field on the site), one flat fill like the site's cyan panels.
  band: "#16b8d4",
};
const FONT = "Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" bgcolor="${C.ink}" style="background-color:${C.ink};border-radius:14px;">
  <a href="${href}" style="display:inline-block;padding:16px 30px;font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:14px;">${label} &rarr;</a>
</td></tr></table>`;
}

function codeBox(token) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" bgcolor="${C.codeBg}" style="background-color:${C.codeBg};border-radius:16px;padding:20px 12px;">
  <div style="font-size:11px;line-height:16px;letter-spacing:2px;font-weight:700;color:#94a3b8;">YOUR CODE</div>
  <div class="code" style="font-size:46px;line-height:56px;font-weight:800;letter-spacing:14px;margin-left:14px;color:${C.code};">${token}</div>
</td></tr></table>`;
}

function infoBox(rows) {
  const cells = rows
    .map(
      ([label, value], i) => `<tr><td style="padding:${i ? "14px" : "0"} 0 0 0;">
  <div style="font-size:12px;line-height:18px;font-weight:600;color:${C.muted};">${label}</div>
  <div style="font-size:15px;line-height:22px;font-weight:700;color:${C.ink};word-break:break-all;">${value}</div></td></tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td bgcolor="${C.well}" style="background-color:${C.well};border-radius:16px;padding:18px 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${cells}</table>
</td></tr></table>`;
}

function para(text) {
  return `<p style="margin:0 0 20px 0;font-size:16px;line-height:26px;color:${C.body};">${text}</p>`;
}

function note(text) {
  return `<p style="margin:18px 0 0 0;font-size:13px;line-height:20px;color:${C.muted};">${text}</p>`;
}

function page(app, t) {
  const preheaderPad = "&#847;&zwnj;&nbsp;".repeat(6);
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(t.subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  :root{color-scheme:light dark;supported-color-schemes:light dark;}
  body{margin:0;padding:0;-webkit-text-size-adjust:100%;}
  a{text-decoration:none;}
  @media only screen and (max-width:480px){
    .px{padding-left:24px !important;padding-right:24px !important;}
    .h1{font-size:32px !important;line-height:36px !important;}
    .inner{padding:22px 20px !important;}
    .wrap{padding-left:12px !important;padding-right:12px !important;}
    .code{font-size:36px !important;letter-spacing:8px !important;}
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page};">${t.preheader}${preheaderPad}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background-color:${C.page};">
<tr><td align="center" class="wrap" style="padding:32px 16px 40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
<tr><td bgcolor="${C.band}" style="background-color:${C.band};border-radius:30px;padding:0 0 20px 0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr><td class="px" style="padding:30px 38px 0 38px;font-family:${FONT};">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="padding:0 12px 0 0;line-height:0;font-size:0;"><img src="${app.logo}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border:0;outline:none;text-decoration:none;border-radius:9px;"></td>
      <td style="font-size:20px;line-height:24px;font-weight:800;letter-spacing:-0.4px;color:${C.ink};">${app.name}</td>
    </tr></table>
  </td></tr>
  <tr><td class="px" style="padding:30px 38px 0 38px;font-family:${FONT};">
    <div class="h1" style="font-size:42px;line-height:46px;font-weight:800;letter-spacing:-1.5px;color:${C.ink};">${t.heading}</div>
    <div style="margin-top:10px;font-size:17px;line-height:26px;font-weight:500;color:${C.sub};">${t.subheading}</div>
  </td></tr>
  <tr><td style="padding:26px 20px 0 20px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td class="inner" bgcolor="${C.card}" style="background-color:${C.card};border-radius:22px;padding:28px 28px 26px 28px;font-family:${FONT};">
${para(t.body)}${t.action}${note(t.note)}
    </td></tr></table>
  </td></tr>
  </table>
</td></tr>
<tr><td align="center" style="padding:28px 16px 0 16px;font-family:${FONT};">
  <div style="font-size:16px;line-height:22px;font-weight:800;letter-spacing:-0.3px;color:#ffffff;">${app.name}</div>
  <div style="margin-top:8px;font-size:12px;line-height:19px;color:${C.footer};">${app.tagline}</div>
  <div style="font-size:12px;line-height:19px;"><a href="${app.site}" style="color:${C.code};text-decoration:none;">${app.siteLabel}</a></div>
  <div style="margin-top:12px;font-size:11px;line-height:17px;color:${C.footerDim};">${t.reason}</div>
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
  const secureNote = `If this was you, you're all set. If it wasn't, <a href="${app.secureUrl}" style="color:${C.link};text-decoration:none;font-weight:600;">reset your password</a> right away.`;
  return [
    {
      file: "01-confirm-signup.html",
      template: "Confirm sign up",
      subject: `Confirm your email for ${n}`,
      preheader: `One tap to confirm your email and finish creating your ${n} account.`,
      heading: `Welcome to ${n}.`,
      subheading: "Confirm your email to finish signing up.",
      body: `Tap the button to confirm your email address and finish creating your ${n} account.`,
      action: button("{{ .ConfirmationURL }}", "Confirm email"),
      note: "This link works once. Didn't sign up? Ignore this email and no account will be created.",
      reason: `You're getting this because this email was used to sign up for ${n}.`,
    },
    {
      file: "02-invite-user.html",
      template: "Invite user",
      subject: `You're invited to ${n}`,
      preheader: `Accept your invite and set up your ${n} account.`,
      heading: "You're invited.",
      subheading: `Join ${n} in one tap.`,
      body: `You've been invited to join ${n}. Tap the button to accept and set up your account.`,
      action: button("{{ .ConfirmationURL }}", "Accept invite"),
      note: "This link works once. Weren't expecting this? You can ignore this email.",
      reason: `You're getting this because someone invited this email to ${n}.`,
    },
    {
      file: "03-magic-link.html",
      template: "Magic link",
      subject: `Your ${n} sign-in link`,
      preheader: `Tap to sign in to ${n}. No password needed.`,
      heading: `Sign in to ${n}.`,
      subheading: "Your one-tap sign-in link is here.",
      body: `Tap the button to sign in to your ${n} account.`,
      action: button("{{ .ConfirmationURL }}", "Sign in"),
      note: "This link works once. Didn't ask for it? Ignore this email. Nobody can sign in without it.",
      reason: `You're getting this because someone asked to sign in to ${n} with this email.`,
    },
    {
      file: "04-change-email-address.html",
      template: "Change email address",
      subject: `Confirm your new email for ${n}`,
      preheader: `Confirm the new email address on your ${n} account.`,
      heading: "Confirm your new email.",
      subheading: "One tap and your new address is set.",
      body: `Tap the button to confirm the new email address for your ${n} account.`,
      action: infoBox([
        ["Current email", "{{ .Email }}"],
        ["New email", "{{ .NewEmail }}"],
      ]) + `<div style="height:20px;line-height:20px;font-size:0;">&nbsp;</div>` + button("{{ .ConfirmationURL }}", "Confirm change"),
      note: "This link works once. Didn't ask for this? Ignore this email and your email stays the same.",
      reason: accountReason,
    },
    {
      file: "05-reset-password.html",
      template: "Reset password",
      subject: `Reset your ${n} password`,
      preheader: `Choose a new password for your ${n} account.`,
      heading: "Reset your password.",
      subheading: "Choose a new one in one tap.",
      body: `We got a request to reset the password for your ${n} account. Tap the button to choose a new one.`,
      action: button("{{ .ConfirmationURL }}", "Reset password"),
      note: "This link works once. Didn't ask for this? Ignore this email and your password stays the same.",
      reason: `You're getting this because someone asked to reset the password for this email on ${n}.`,
    },
    {
      file: "06-reauthentication.html",
      template: "Reauthentication",
      subject: `Your ${n} confirmation code`,
      preheader: `Enter this code in ${n} to confirm the change on your account.`,
      heading: "Confirm it's you.",
      subheading: "Enter this code to approve the change.",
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
      heading: "Your password was changed.",
      subheading: "A quick heads-up about your account.",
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
      heading: "Your email was changed.",
      subheading: "A quick heads-up about your account.",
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
      heading: "Your phone number was changed.",
      subheading: "A quick heads-up about your account.",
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
      heading: "New sign-in method linked.",
      subheading: "A quick heads-up about your account.",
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
      heading: "Sign-in method removed.",
      subheading: "A quick heads-up about your account.",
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
      heading: "Two-step verification added.",
      subheading: "A quick heads-up about your account.",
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
      heading: "Two-step verification removed.",
      subheading: "A quick heads-up about your account.",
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

Branded templates for Supabase Auth (Authentication → Emails → Templates), in
the same layout as Game of Creators' templates, in Linkto's colours.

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
  Pages: \`${APPS.pages.logo}\` (both from public/brand, with the logo's 14/64
  corners drawn in, so they match in clients that ignore border-radius).
- After the "Hinge" logo change deploys, paste the templates again: **the
  Pages templates into the Pages project** (they now show the Linkto Pages app
  icon instead of the Linkto one), and the Linkto templates into the Linkto
  project (the header band is now flat cyan instead of the old logo's
  gradient, and the icon loads from public/brand). Deploy the site first, or
  the icon URLs will 404 in the emails.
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
