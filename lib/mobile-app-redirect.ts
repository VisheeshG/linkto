/**
 * Converts common social / media web URLs into native app opens on mobile.
 * Android uses intent:// URLs; iOS uses custom URL schemes.
 */

export type MobileRedirectTargets = {
  webUrl: string;
  /** iOS / generic custom-scheme URL */
  appUrl: string | null;
  /** Chrome on Android */
  androidIntent: string | null;
};

const ANDROID_PACKAGES: Record<string, string> = {
  youtube: "com.google.android.youtube",
  instagram: "com.instagram.android",
  tiktok: "com.zhiliaoapp.musically",
  twitter: "com.twitter.android",
  facebook: "com.facebook.katana",
  spotify: "com.spotify.music",
};

function buildAndroidIntent(webUrl: string, packageId: string): string {
  const parsed = new URL(webUrl);
  const path = `${parsed.host}${parsed.pathname}${parsed.search}`;
  return `intent://${path}#Intent;scheme=https;package=${packageId};S.browser_fallback_url=${encodeURIComponent(webUrl)};end`;
}

function extractYouTubeVideoId(url: URL): string | null {
  if (url.hostname === "youtu.be" || url.hostname.endsWith(".youtu.be")) {
    const id = url.pathname.replace(/^\//, "").split("/")[0];
    return id || null;
  }
  const v = url.searchParams.get("v");
  if (v) return v;
  const shorts = url.pathname.match(/\/shorts\/([^/?]+)/);
  if (shorts) return shorts[1];
  const embed = url.pathname.match(/\/embed\/([^/?]+)/);
  if (embed) return embed[1];
  return null;
}

function resolveYouTube(webUrl: string, os: string): MobileRedirectTargets {
  let parsed: URL;
  try {
    parsed = new URL(webUrl);
  } catch {
    return { webUrl, appUrl: null, androidIntent: null };
  }

  const videoId = extractYouTubeVideoId(parsed);
  const pathWithQuery = `${parsed.pathname}${parsed.search}`;

  if (os === "Android") {
    return {
      webUrl,
      appUrl: null,
      androidIntent: buildAndroidIntent(webUrl, ANDROID_PACKAGES.youtube),
    };
  }

  if (videoId) {
    const appUrl = `youtube://www.youtube.com/watch?v=${videoId}`;
    return { webUrl, appUrl, androidIntent: null };
  }

  // Podcasts, playlists, channels — open YouTube app at same path
  const appUrl = `youtube://www.youtube.com${pathWithQuery}`;
  return { webUrl, appUrl, androidIntent: null };
}

function resolveInstagram(webUrl: string, os: string): MobileRedirectTargets {
  let parsed: URL;
  try {
    parsed = new URL(webUrl);
  } catch {
    return { webUrl, appUrl: null, androidIntent: null };
  }

  const path = parsed.pathname.replace(/\/$/, "") || "/";
  const appUrl = `instagram://www.instagram.com${path}${parsed.search}`;

  if (os === "Android") {
    return {
      webUrl,
      appUrl,
      androidIntent: buildAndroidIntent(webUrl, ANDROID_PACKAGES.instagram),
    };
  }

  return { webUrl, appUrl, androidIntent: null };
}

function resolveTikTok(webUrl: string, os: string): MobileRedirectTargets {
  if (os === "Android") {
    return {
      webUrl,
      appUrl: null,
      androidIntent: buildAndroidIntent(webUrl, ANDROID_PACKAGES.tiktok),
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(webUrl);
  } catch {
    return { webUrl, appUrl: null, androidIntent: null };
  }

  const appUrl = `snssdk1233://${parsed.host}${parsed.pathname}${parsed.search}`;
  return { webUrl, appUrl, androidIntent: null };
}

function resolveTwitter(webUrl: string, os: string): MobileRedirectTargets {
  let parsed: URL;
  try {
    parsed = new URL(webUrl);
  } catch {
    return { webUrl, appUrl: null, androidIntent: null };
  }

  const statusMatch = parsed.pathname.match(/\/status\/(\d+)/);
  let appUrl: string | null = null;

  if (statusMatch) {
    appUrl = `twitter://status?id=${statusMatch[1]}`;
  } else {
    appUrl = `twitter://${parsed.host}${parsed.pathname}${parsed.search}`;
  }

  if (os === "Android") {
    return {
      webUrl,
      appUrl,
      androidIntent: buildAndroidIntent(webUrl, ANDROID_PACKAGES.twitter),
    };
  }

  return { webUrl, appUrl, androidIntent: null };
}

function resolveSpotify(webUrl: string, os: string): MobileRedirectTargets {
  let parsed: URL;
  try {
    parsed = new URL(webUrl);
  } catch {
    return { webUrl, appUrl: null, androidIntent: null };
  }

  const path = parsed.pathname + parsed.search;
  const appUrl = `spotify:${path}`;

  if (os === "Android") {
    return {
      webUrl,
      appUrl,
      androidIntent: buildAndroidIntent(webUrl, ANDROID_PACKAGES.spotify),
    };
  }

  return { webUrl, appUrl, androidIntent: null };
}

function detectPlatform(hostname: string): string | null {
  const host = hostname.toLowerCase().replace(/^www\./, "");

  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtu.be" ||
    host.endsWith(".youtube.com")
  ) {
    return "youtube";
  }
  if (host === "instagram.com" || host.endsWith(".instagram.com")) {
    return "instagram";
  }
  if (
    host === "tiktok.com" ||
    host === "vm.tiktok.com" ||
    host === "vt.tiktok.com" ||
    host.endsWith(".tiktok.com")
  ) {
    return "tiktok";
  }
  if (
    host === "twitter.com" ||
    host === "x.com" ||
    host === "mobile.twitter.com"
  ) {
    return "twitter";
  }
  if (host === "facebook.com" || host === "m.facebook.com" || host === "fb.watch") {
    return "facebook";
  }
  if (host === "open.spotify.com" || host === "spotify.com") {
    return "spotify";
  }

  return null;
}

/** Resolve native-app targets from a destination URL and device OS. */
export function resolveMobileAppRedirect(
  destinationUrl: string,
  os: string
): MobileRedirectTargets | null {
  let parsed: URL;
  try {
    parsed = new URL(destinationUrl);
  } catch {
    return null;
  }

  if (!["Android", "iOS"].includes(os)) {
    return null;
  }

  const platform = detectPlatform(parsed.hostname);
  if (!platform) return null;

  switch (platform) {
    case "youtube":
      return resolveYouTube(destinationUrl, os);
    case "instagram":
      return resolveInstagram(destinationUrl, os);
    case "tiktok":
      return resolveTikTok(destinationUrl, os);
    case "twitter":
      return resolveTwitter(destinationUrl, os);
    case "spotify":
      return resolveSpotify(destinationUrl, os);
    case "facebook":
      if (os === "Android") {
        return {
          webUrl: destinationUrl,
          appUrl: null,
          androidIntent: buildAndroidIntent(
            destinationUrl,
            ANDROID_PACKAGES.facebook
          ),
        };
      }
      return {
        webUrl: destinationUrl,
        appUrl: `fb://${parsed.host}${parsed.pathname}${parsed.search}`,
        androidIntent: null,
      };
    default:
      return null;
  }
}

export function canOpenInNativeApp(destinationUrl: string): boolean {
  try {
    const parsed = new URL(destinationUrl);
    return detectPlatform(parsed.hostname) !== null;
  } catch {
    return false;
  }
}

/** JSON string literal that is safe to embed inside an inline <script>. */
function toScriptLiteral(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** Minimal HTML page: try native app, then fall back to web URL. */
export function buildMobileAppRedirectHtml(targets: MobileRedirectTargets): string {
  const webUrl = toScriptLiteral(targets.webUrl);
  const appUrl = targets.appUrl ? toScriptLiteral(targets.appUrl) : "null";
  const androidIntent = targets.androidIntent
    ? toScriptLiteral(targets.androidIntent)
    : "null";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex" />
  <meta name="color-scheme" content="light dark" />
  <title>Opening the app…</title>
  <style>
:root{--bg:#f8fafc;--ink:#0f172a;--text:#475569;--line:#e2e8f0;--link:#0b6677;--spin:#0891b2}
@media (prefers-color-scheme:dark){:root{--bg:#020617;--ink:#f1f5f9;--text:#cbd5e1;--line:#1e293b;--link:#67e8f9;--spin:#22d3ee}}
body{margin:0;min-height:100vh;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px 16px;box-sizing:border-box;background:var(--bg);color:var(--text);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center}
main{max-width:360px}
svg{display:block;margin:0 auto 20px}
h1{margin:0 0 6px;color:var(--ink);font-size:18px;font-weight:600}
p{margin:0}
.spin{width:20px;height:20px;margin:20px auto 0;border:2px solid var(--line);border-top-color:var(--spin);border-radius:50%;animation:s .8s linear infinite}
@keyframes s{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation:none}}
a{display:inline-block;margin-top:20px;color:var(--link);font-weight:500;text-decoration:none}
a:hover{text-decoration:underline}
a:focus-visible{outline:2px solid var(--link);outline-offset:3px;border-radius:4px}
  </style>
</head>
<body>
  <main>
  <svg width="40" height="40" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="g" x1="8" y1="24" x2="24" y2="8" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3aa0d2"/><stop offset=".5" stop-color="#06c3d4"/><stop offset="1" stop-color="#12dd9d"/></linearGradient><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><rect width="32" height="32" fill="#fff"/><path d="M10.2 21.8 22 10M16.2 9.5h6.3v6.3" fill="none" stroke="#000" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/></mask></defs><rect width="32" height="32" rx="8" fill="#0b1220"/><g fill="none" stroke="#fff" stroke-opacity=".94" stroke-width="2.1" mask="url(#m)"><rect x="4.6" y="14.3" width="14.4" height="9.4" rx="4.7" transform="rotate(-40 11.8 19)"/><rect x="13" y="8.3" width="14.4" height="9.4" rx="4.7" transform="rotate(-40 20.2 13)"/></g><path d="M10.2 21.8 22 10M16.2 9.5h6.3v6.3" fill="none" stroke="url(#g)" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
  <h1 role="status">Opening the app…</h1>
  <p>If nothing happens in a few seconds, open the link in your browser instead.</p>
  <div class="spin" aria-hidden="true"></div>
  <a id="fallback" href="#">Continue in browser</a>
  </main>
  <script>
    (function () {
      var webUrl = ${webUrl};
      var appUrl = ${appUrl};
      var androidIntent = ${androidIntent};
      var ua = navigator.userAgent || "";
      var isAndroid = /android/i.test(ua);
      var link = document.getElementById("fallback");
      link.href = webUrl;
      link.textContent = "Continue in browser";
      function openWeb() { window.location.replace(webUrl); }
      function tryApp() {
        if (isAndroid && androidIntent) {
          window.location.href = androidIntent;
        } else if (appUrl) {
          window.location.href = appUrl;
        } else {
          openWeb();
          return;
        }
        setTimeout(openWeb, 2500);
      }
      tryApp();
    })();
  </script>
</body>
</html>`;
}
