const SUPABASE_SHARED_POOLER_HOST = /aws-[a-z0-9-]+\.pooler\.supabase\.com/i;

function stripWrappingQuotes(value: string): string {
  const first = value[0];
  const last = value[value.length - 1];
  return value.length >= 2 && ((first === '"' && last === '"') || (first === "'" && last === "'"))
    ? value.slice(1, -1)
    : value;
}

/**
 * Repairs common copy/paste mistakes in Supabase shared-pooler URLs.
 *
 * Vercel users often paste the dashboard template with quotes, omit the `@`
 * between password and host, or paste a password without URL-encoding it.
 * Prisma rejects those values before the application can report a useful
 * configuration error. Rebuilding the known pooler authority here makes the
 * operation idempotent for correct URLs and keeps the password out of logs.
 */
export function normalizeDatabaseUrl(rawValue?: string): string | undefined {
  if (!rawValue) return rawValue;

  let value = rawValue.trim().replace(/^DATABASE_URL\s*=\s*/i, "");
  value = stripWrappingQuotes(value);

  const scheme = /^(postgres(?:ql)?:\/\/)/i.exec(value);
  const host = SUPABASE_SHARED_POOLER_HOST.exec(value);
  if (!scheme || !host || host.index == null) return value;

  const authorityStart = scheme[0].length;
  const passwordSeparator = value.indexOf(":", authorityStart);
  if (passwordSeparator === -1 || passwordSeparator >= host.index) return value;

  const username = value.slice(authorityStart, passwordSeparator);
  let password = value.slice(passwordSeparator + 1, host.index);
  if (password.endsWith("@")) password = password.slice(0, -1);
  password = stripWrappingQuotes(password);

  let decodedPassword = password;
  try {
    decodedPassword = decodeURIComponent(password);
  } catch {
    // A stray percent sign means the password was not encoded yet.
  }

  const encodedPassword = encodeURIComponent(decodedPassword);
  const suffix = value.slice(host.index + host[0].length);
  return `${scheme[0]}${username}:${encodedPassword}@${host[0]}${suffix}`;
}
