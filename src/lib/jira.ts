export function getJiraUrl(
  id?: string | null,
  baseUrl?: string | null
): string | null {
  const trimmedId = id?.trim();
  if (!trimmedId) return null;

  if (/^https?:\/\//i.test(trimmedId)) {
    return trimmedId;
  }

  const base = (baseUrl || process.env.NEXT_PUBLIC_JIRA_BASE_URL || "").trim();
  if (!base || !/^https?:\/\//i.test(base)) {
    return null;
  }

  return `${base.replace(/\/$/, "")}/${trimmedId.replace(/^\//, "")}`;
}
