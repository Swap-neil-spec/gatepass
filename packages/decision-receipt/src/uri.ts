function isAlpha(c: string): boolean {
  return (c >= "A" && c <= "Z") || (c >= "a" && c <= "z");
}
function isDigit(c: string): boolean {
  return c >= "0" && c <= "9";
}
function isHex(c: string): boolean {
  return isDigit(c) || (c >= "A" && c <= "F") || (c >= "a" && c <= "f");
}
function isUnreserved(c: string): boolean {
  return isAlpha(c) || isDigit(c) || "-._~".includes(c);
}
function isSubDelim(c: string): boolean {
  return "!$&'()*+,;=".includes(c);
}
function isPchar(c: string): boolean {
  return isUnreserved(c) || isSubDelim(c) || c === ":" || c === "@";
}

function allOf(s: string, ok: (c: string) => boolean): boolean {
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] === "%") {
      if (i + 2 >= s.length || !isHex(s[i + 1] ?? "") || !isHex(s[i + 2] ?? "")) return false;
      i += 2;
      continue;
    }
    if (!ok(s[i] ?? "")) return false;
  }
  return true;
}

export function isStringOrURI(value: string): boolean {
  if (!value.includes(":")) return true;
  return isURI(value);
}

function isURI(s: string): boolean {
  const colon = s.indexOf(":");
  if (colon < 1 || !isAlpha(s[0] ?? "")) return false;
  for (let i = 1; i < colon; i += 1) {
    const c = s[i] ?? "";
    if (!(isAlpha(c) || isDigit(c) || c === "+" || c === "-" || c === ".")) return false;
  }
  let rest = s.slice(colon + 1);
  const hash = rest.indexOf("#");
  if (hash >= 0) {
    if (!allOf(rest.slice(hash + 1), (c) => isPchar(c) || c === "/" || c === "?")) return false;
    rest = rest.slice(0, hash);
  }
  const query = rest.indexOf("?");
  if (query >= 0) {
    if (!allOf(rest.slice(query + 1), (c) => isPchar(c) || c === "/" || c === "?")) return false;
    rest = rest.slice(0, query);
  }
  let path = rest;
  if (rest.startsWith("//")) {
    const authority = rest.slice(2);
    const slash = authority.indexOf("/");
    const end = slash < 0 ? authority.length : slash;
    if (!isAuthority(authority.slice(0, end))) return false;
    path = authority.slice(end);
  }
  return allOf(path, (c) => isPchar(c) || c === "/");
}

function isAuthority(a: string): boolean {
  const at = a.indexOf("@");
  let host = a;
  if (at >= 0) {
    if (!allOf(a.slice(0, at), (c) => isUnreserved(c) || isSubDelim(c) || c === ":")) return false;
    host = a.slice(at + 1);
  }
  let port = "";
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    if (end < 0) return false;
    port = host.slice(end + 1);
    host = "";
    if (port !== "") {
      if (!port.startsWith(":")) return false;
      port = port.slice(1);
    }
  } else {
    const colon = host.indexOf(":");
    if (colon >= 0) {
      port = host.slice(colon + 1);
      host = host.slice(0, colon);
    }
  }
  if (![...port].every((c) => isDigit(c))) return false;
  return allOf(host, (c) => isUnreserved(c) || isSubDelim(c));
}
