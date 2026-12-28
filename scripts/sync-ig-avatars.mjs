import { mkdir, writeFile } from "node:fs/promises";

const HANDLES = [
  "misfit_mountain_growerz",
  "connect.the.cuts.studio",
  "shopgreentruck",
  "dirtbaggrower",
  "dabbing_granny",
  "calibearglass",
  "207glassco",
  "royalriverbotanicals"
];

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const AVATAR_DIRECTORY = new URL("../assets/ig/", import.meta.url);
const MINIMUM_IMAGE_BYTES = 2000;

function extractAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? "")
    .replaceAll("&amp;", "&")
    .replaceAll("&#39;", "'")
    .replaceAll("&quot;", '"');
}

function extractOgImage(html) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (extractAttribute(tag, "property").toLowerCase() === "og:image") {
      const content = extractAttribute(tag, "content");
      if (content) return content;
    }
  }
  return null;
}

async function fetchWithUserAgent(url) {
  return fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(15000)
  });
}

async function profileImageUrls(handle) {
  const urls = [];
  let instagramUnavailable = false;
  const profileInfoUrl = new URL("https://www.instagram.com/api/v1/users/web_profile_info/");
  profileInfoUrl.searchParams.set("username", handle);

  try {
    const response = await fetchWithUserAgent(profileInfoUrl);
    if (response.ok) {
      const data = await response.json();
      const user = data?.data?.user;
      if (typeof user?.profile_pic_url_hd === "string") urls.push(user.profile_pic_url_hd);
      if (typeof user?.profile_pic_url === "string") urls.push(user.profile_pic_url);
    } else {
      instagramUnavailable = true;
    }
  } catch {
    instagramUnavailable = true;
  }

  try {
    const response = await fetchWithUserAgent(`https://www.instagram.com/${encodeURIComponent(handle)}/`);
    if (response.ok) {
      const imageUrl = extractOgImage(await response.text());
      if (imageUrl) urls.push(new URL(imageUrl, response.url).href);
    } else {
      instagramUnavailable = true;
    }
  } catch {
    instagramUnavailable = true;
  }

  urls.push(`https://unavatar.io/instagram/${encodeURIComponent(handle)}`);
  return { urls: [...new Set(urls)], instagramUnavailable };
}

async function downloadImage(url) {
  try {
    const response = await fetchWithUserAgent(url);
    const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (response.status !== 200 || !contentType?.startsWith("image/")) return null;

    const image = Buffer.from(await response.arrayBuffer());
    if (image.length <= MINIMUM_IMAGE_BYTES) return null;
    return image;
  } catch {
    return null;
  }
}

await mkdir(AVATAR_DIRECTORY, { recursive: true });

for (const handle of HANDLES) {
  const { urls, instagramUnavailable } = await profileImageUrls(handle);
  let saved = false;

  for (const url of urls) {
    const image = await downloadImage(url);
    if (!image) continue;

    await writeFile(new URL(`${handle}.jpg`, AVATAR_DIRECTORY), image);
    console.log(`SAVED @${handle} (${image.length} bytes)`);
    saved = true;
    break;
  }

  if (!saved) {
    const reason = instagramUnavailable
      ? "Instagram profile endpoints were blocked or unavailable, and no fallback returned a valid image"
      : "no source returned an HTTP 200 image larger than 2000 bytes";
    console.log(`SKIP @${handle}: ${reason}; using the monogram fallback`);
  }
}
