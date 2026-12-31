// Serve verify.usegatepass.com and signup.usegatepass.com from this site.
// Public URLs stay the same. Files live under /_hosts/<app> so they do not
// collide with the apex /assets, /verify/, or /signup/ pages.

const HOSTS = {
  "verify.usegatepass.com": "/_hosts/verify",
  "signup.usegatepass.com": "/_hosts/signup",
};

function directoryIndex(pathname) {
  if (pathname.endsWith("/")) return pathname + "index.html";
  return pathname;
}

function finish(source, request) {
  const headers = new Headers(source.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.delete("transfer-encoding");
  return new Response(request.method === "HEAD" ? null : source.body, {
    status: source.status,
    statusText: source.statusText,
    headers,
  });
}

export default async (request) => {
  const url = new URL(request.url);
  const prefix = HOSTS[url.hostname.toLowerCase()];
  if (!prefix) return;
  if (url.pathname.startsWith("/_hosts/")) return;
  if (url.pathname === "/api/waitlist" || url.pathname.startsWith("/.netlify/")) return;
  if (request.headers.get("x-gatepass-host-probe") === "1") return;

  if (url.hostname.toLowerCase() === "signup.usegatepass.com" && url.pathname === "/mint") {
    return Response.redirect(new URL("/mint/", url), 301);
  }
  if (
    url.hostname.toLowerCase() === "verify.usegatepass.com" &&
    /^\/s\/(valid|tampered|revoked|rejected)$/.test(url.pathname)
  ) {
    return Response.redirect(new URL(url.pathname + "/", url), 301);
  }

  const targetPath = prefix + directoryIndex(url.pathname);
  const probeUrl = new URL(targetPath + url.search, url.origin);
  const probe = await fetch(probeUrl, {
    headers: { "x-gatepass-host-probe": "1" },
    redirect: "manual",
  });

  if (probe.status === 404) {
    const fallback = await fetch(new URL(prefix + "/index.html" + url.search, url.origin), {
      headers: { "x-gatepass-host-probe": "1" },
      redirect: "manual",
    });
    return finish(fallback, request);
  }
  if (probe.status >= 300 && probe.status < 400) {
    const location = probe.headers.get("location") || "";
    const next = new URL(location, probeUrl);
    if (next.pathname.startsWith(prefix + "/")) {
      const publicPath = next.pathname.slice(prefix.length) || "/";
      return Response.redirect(new URL(publicPath + next.search, url.origin), probe.status);
    }
  }
  // Returning a response ends the request chain before redirect rules run.
  if (probe.ok) return finish(probe, request);
  return new URL(targetPath + url.search, url.origin);
};

export const config = { path: "/*" };
