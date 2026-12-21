export type AuthSearch = {
  mode?: "signup" | "recovery";
  role?: "job_seeker" | "employer";
};

export function validateAuthSearch(search: Record<string, unknown>): AuthSearch {
  const mode = search["mode"];
  const role = search["role"];

  return {
    ...(mode === "signup" || mode === "recovery" ? { mode } : {}),
    ...(role === "job_seeker" || role === "employer" ? { role } : {}),
  };
}
