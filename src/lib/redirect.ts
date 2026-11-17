/** Only same-origin paths are allowed as post-sign-in redirect targets (no open redirects). */
export const safeRedirect = (target: string | undefined) => (target?.startsWith("/") && !target.startsWith("//") ? target : "/");
