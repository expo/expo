import { recoverNotFoundAsync } from '../worker/url-recovery.ts';

const NOT_FOUND_MARKDOWN = `# Page not found

No markdown exists for this path. Useful starting points:

- [Documentation index](https://docs.expo.dev/llms.txt)
- [Sitemap](https://docs.expo.dev/sitemap.xml)
- [Documentation home](https://docs.expo.dev/)
`;

const NOT_FOUND_JSON = JSON.stringify({
  error: {
    status: 404,
    code: "not_found",
    message:
      "No documentation page exists at this path. Find a valid path in the documentation index or the sitemap.",
  },
  links: {
    index: "https://docs.expo.dev/llms.txt",
    sitemap: "https://docs.expo.dev/sitemap.xml",
    home: "https://docs.expo.dev/",
  },
});

const AI_USER_AGENTS = /\b(?:ChatGPT-User|Claude-User|Perplexity-User)\b/i;

function prefersType(accept, wanted) {
  let wantedQuality = 0;
  let htmlQuality = 0;

  for (const entry of accept.split(",")) {
    const [type, ...params] = entry.split(";");
    const name = type.trim().toLowerCase();

    let quality = 1;
    for (const param of params) {
      const [key, value] = param.split("=");
      if (key.trim().toLowerCase() === "q") {
        quality = Number(value);
        if (!Number.isFinite(quality)) quality = 0;
      }
    }

    if (name === wanted) {
      wantedQuality = Math.max(wantedQuality, quality);
    } else if (name === "text/html" || name === "text/*" || name === "*/*") {
      htmlQuality = Math.max(htmlQuality, quality);
    }
  }

  return wantedQuality > 0 && wantedQuality >= htmlQuality;
}

function listsHtml(accept) {
  return accept.split(",").some(entry => entry.split(";")[0].trim().toLowerCase() === "text/html");
}

const PAGE_RANGES = ["text/html", "text/markdown", "text/*", "*/*"];

function acceptsPage(accept) {
  return accept.split(",").some(entry => {
    const [type, ...params] = entry.split(";");
    if (!PAGE_RANGES.includes(type.trim().toLowerCase())) return false;
    const quality = params.map(param => param.split("=")).find(([key]) => key.trim().toLowerCase() === "q");
    return !quality || Number(quality[1]) > 0;
  });
}

async function findMarkdownPathAsync(env, url, pairPath) {
  const pagePath = `${url.pathname.replace(/\/+$/, "")}/index.md`;
  for (const candidate of pairPath ? [pairPath, pagePath] : [pagePath]) {
    const response = await env.ASSETS.fetch(new Request(new URL(candidate, url), { method: "HEAD" }));
    if (response.ok && (response.headers.get("Content-Type") || "").includes("text/markdown")) {
      return candidate;
    }
  }
  return null;
}

function notAcceptable(request, url, page, accept, markdownPath) {
  const links = { html: `${url.origin}${url.pathname}${url.search}` };
  if (markdownPath) links.markdown = `${url.origin}${markdownPath}`;
  const types = markdownPath ? ["text/html", "text/markdown"] : ["text/html"];
  const message = `This page is available as ${types.join(" and ")} only. Send an Accept header that includes ${types.join(" or ")}.`;
  const json = prefersType(accept, "application/json");
  const headers = new Headers(page.headers);
  for (const name of [
    "Content-Length",
    "Content-Encoding",
    "Content-Range",
    "Accept-Ranges",
    "ETag",
    "Last-Modified",
  ]) {
    headers.delete(name);
  }
  headers.set("Content-Type", json ? "application/json; charset=utf-8" : "text/plain; charset=utf-8");
  headers.append("Vary", "Accept");
  page.body?.cancel().catch(() => {});
  const body = json
    ? JSON.stringify({ error: { status: 406, code: "not_acceptable", message }, links })
    : `${message}\n\ntext/html: ${links.html}\n${markdownPath ? `text/markdown: ${links.markdown}\n` : ""}`;
  return new Response(request.method === "HEAD" ? null : body, { status: 406, headers });
}

async function pageCanonicalAsync(env, url) {
  const pagePath = url.pathname.replace(/(?:\/index)?\.md$/, "/");
  const page = await env.ASSETS.fetch(new Request(new URL(pagePath, url)));
  if (!page.ok || !(page.headers.get("Content-Type") || "").includes("text/html")) {
    await page.body?.cancel();
    return null;
  }
  let canonical = null;
  let bodyStarted = false;
  const reader = new HTMLRewriter()
    .on('link[rel="canonical"]', {
      element(link) {
        canonical ??= link.getAttribute("href");
      },
    })
    .on("body", {
      element() {
        bodyStarted = true;
      },
    })
    .transform(page)
    .body.getReader();
  while (!canonical && !bodyStarted) {
    const { done } = await reader.read();
    if (done) break;
  }
  await reader.cancel();
  return canonical;
}

function upgradeHelperPairPath(url) {
  if (!/^\/bare\/upgrade\/?$/.test(url.pathname)) return null;

  const from = (url.searchParams.get("fromSdk") || "").replace(/\.md$/, "");
  const to = (url.searchParams.get("toSdk") || "").replace(/\.md$/, "");
  const version = /^(\d+|unversioned)$/;
  if (!from || !to || from === to || !version.test(from) || !version.test(to)) {
    return null;
  }

  return `/bare/upgrade/${from}-to-${to}/index.md`;
}

function markdownToHtmlPath(pathname) {
  if (pathname.startsWith("//") || pathname.endsWith("/.md")) return null;
  const htmlPath =
    pathname === "/index.md"
      ? "/"
      : pathname.endsWith("/index.md")
        ? pathname.slice(0, -"/index.md".length)
        : pathname.slice(0, -".md".length);
  if (/\.[a-z]+$/i.test(htmlPath)) return null;
  return htmlPath.replace(/\/+$/, "") || "/";
}

function htmlToMarkdownPath(pathname) {
  if (pathname.startsWith("//")) return null;
  const trimmed = pathname.replace(/\/+$/, "");
  if (!trimmed) return "/index.md";
  if (trimmed.endsWith(".md")) return trimmed;
  if (/\.[a-z]+$/i.test(trimmed)) return null;
  return `${trimmed}.md`;
}

async function fetchHtmlRedirectAsync(env, url, htmlPath) {
  const candidates = htmlPath === "/" ? [htmlPath] : [htmlPath, `${htmlPath}/`];
  for (const candidate of candidates) {
    const htmlUrl = new URL(url);
    htmlUrl.pathname = candidate;
    const htmlResponse = await env.ASSETS.fetch(
      new Request(htmlUrl, { method: "HEAD", redirect: "manual" })
    );
    htmlResponse.body?.cancel().catch(() => {});
    if (
      htmlResponse.status === 301 ||
      htmlResponse.status === 302 ||
      htmlResponse.status === 307 ||
      htmlResponse.status === 308
    ) {
      return { htmlUrl, htmlResponse };
    }
    if (htmlResponse.status !== 404) {
      return null;
    }
  }
  return null;
}

async function mirrorMarkdownRedirectAsync(env, url) {
  const htmlPath = markdownToHtmlPath(url.pathname);
  if (!htmlPath) return null;

  const matched = await fetchHtmlRedirectAsync(env, url, htmlPath);
  if (!matched) return null;

  const { htmlUrl, htmlResponse } = matched;

  const location = htmlResponse.headers.get("Location");
  if (!location) return null;

  let target;
  try {
    target = new URL(location, htmlUrl);
  } catch {
    return null;
  }

  if (target.origin !== url.origin) return null;

  const targetPagePath = target.pathname.replace(/\/+$/, "") || "/";
  if (targetPagePath === htmlPath) return null;

  const mdPath = htmlToMarkdownPath(target.pathname);
  if (!mdPath || mdPath === url.pathname) return null;

  const headers = new Headers(htmlResponse.headers);
  headers.set("Location", `${mdPath}${target.search || url.search}${target.hash}`);
  headers.delete("Content-Length");
  headers.delete("Content-Type");
  headers.delete("Content-Encoding");
  return new Response(null, { status: htmlResponse.status, headers });
}

export default {
  async fetch(request, env) {
    const accept = request.headers.get("Accept") || "";
    const url = new URL(request.url);
    const pairPath = upgradeHelperPairPath(url);

    const directMarkdown = url.pathname.endsWith(".md");
    const wantsMarkdown =
      directMarkdown ||
      prefersType(accept, "text/markdown") ||
      (pairPath !== null && /\.md$/.test(url.searchParams.get("toSdk") || ""));
    const offersMarkdown =
      !wantsMarkdown && AI_USER_AGENTS.test(request.headers.get("User-Agent") || "");

    if (wantsMarkdown || offersMarkdown) {
      if (!directMarkdown) {
        let mdPath = url.pathname;
        if (!mdPath.endsWith("/")) mdPath += "/";
        mdPath += "index.md";

        const candidates = [];
        if (pairPath) candidates.push(pairPath);
        candidates.push(mdPath);

        for (const candidate of candidates) {
          url.pathname = candidate;
          const mdResponse = await env.ASSETS.fetch(new Request(url, request));

          const contentType = mdResponse.headers.get("Content-Type") || "";
          if (
            (mdResponse.ok && contentType.includes("text/markdown")) ||
            mdResponse.status === 304 ||
            mdResponse.status === 416 ||
            mdResponse.status >= 500
          ) {
            const response = new Response(mdResponse.body, mdResponse);
            if (contentType.includes("text/markdown")) {
              response.headers.set("Content-Type", "text/markdown; charset=utf-8");
            }
            response.headers.append("Vary", offersMarkdown ? "Accept, User-Agent" : "Accept");
            return response;
          }
        }
      }
    }

    if (wantsMarkdown) {
      const passthrough = await env.ASSETS.fetch(request);
      if (directMarkdown && passthrough.ok) {
        const canonical = await pageCanonicalAsync(env, url).catch(error => {
          console.error(
            "Canonical lookup failed:",
            error instanceof Error ? error.message : "Unknown error"
          );
          return null;
        });
        if (!canonical) return passthrough;
        const response = new Response(passthrough.body, passthrough);
        response.headers.append("Link", `<${canonical}>; rel="canonical"`);
        return response;
      }
      if (
        (directMarkdown && passthrough.status !== 404) ||
        (passthrough.status >= 300 && passthrough.status < 400)
      ) {
        return passthrough;
      }

      if (passthrough.status === 404) {
        if (directMarkdown) {
          const redirected = await mirrorMarkdownRedirectAsync(env, url).catch(() => null);
          if (redirected) {
            passthrough.body?.cancel().catch(() => {});
            return redirected;
          }
        }
        const recovered = await recoverNotFoundAsync(request, env, true).catch(() => null);
        if (recovered) {
          passthrough.body?.cancel().catch(() => {});
          return recovered;
        }
      }

      return new Response(request.method === "HEAD" ? null : NOT_FOUND_MARKDOWN, {
        status: 404,
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          Vary: "Accept",
        },
      });
    }

    const htmlResponse = await env.ASSETS.fetch(request);
    if (htmlResponse.status === 404) {
      const recovered = await recoverNotFoundAsync(request, env, false).catch(() => null);
      if (recovered) return recovered;

      const wantsJson =
        prefersType(accept, "application/json") ||
        (url.pathname.startsWith("/api/") && !listsHtml(accept));

      if (wantsJson) {
        return new Response(request.method === "HEAD" ? null : NOT_FOUND_JSON, {
          status: 404,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            Vary: "Accept",
          },
        });
      }
    }
    if (
      htmlResponse.ok &&
      (htmlResponse.headers.get("Content-Type") || "").includes("text/html") &&
      !offersMarkdown &&
      accept.trim() &&
      !acceptsPage(accept)
    ) {
      const markdownPath = await findMarkdownPathAsync(env, url, pairPath).catch(() => null);
      return notAcceptable(request, url, htmlResponse, accept, markdownPath);
    }
    const response = new Response(htmlResponse.body, htmlResponse);
    response.headers.append("Vary", "Accept");
    return response;
  },
};
